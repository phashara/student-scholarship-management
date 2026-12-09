# Handoff: student-scholarship-management → Claude

> Repo: https://github.com/phashara/student-scholarship-management (clone ที่ `/tmp/student-scholarship-management` ถ้ายังอยู่)
> Stack: Vite + React 19 + TS + Tailwind v4 (GitHub Pages) · Firebase Cloud Functions v2 (`nodejs22`, `asia-southeast1`) · Named Firestore DB `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0` · project `alpine-insight-1t3g1`
> อ่าน `CLAUDE.md` ใน repo ก่อน (conventions: UI ภาษาไทย, โค้ด/คอมเมนต์ภาษาอังกฤษ, tests เป็น `.cjs` ใน `tests/`)
> Commands: `npm run lint` · `npm run build` · `node --test tests/*.cjs` (ตอนนี้ผ่าน 60/60)

ผลทั้งหมดมาจากการ **รีวิว read-only** (ยังไม่ได้แก้โค้ดใดๆ) โดยทีม swarm 3 คน + verifier ตรวจกับโค้ดจริงแล้ว ตัวเลขบรรทัดอ้างอิงจากโค้ด ณ วันที่รีวิว (ควร `grep` ยืนยันก่อนแก้)

---

## 1. โจทย์ที่ผู้ใช้ต้องการ

1. แก้ปัญหาที่รีวิวพบในระบบรับสมัครทุนเดิม
2. เพิ่ม **ระบบรับบริจาคทุนการศึกษา** โดยตอบคำถามว่า "ทำรวมเลย หรือแยก 2 ระบบแล้วต่อกัน"

### ข้อกำหนดระบบบริจาค (จากผู้ใช้ — ห้ามเบี่ยง)
- ใช้ **ภายในคณะ** ไม่ยุ่งกับระบบการเงิน **ไม่ออกใบเสร็จ/ใบกำกับภาษีเอง** (เจ้าหน้าที่ทำบันทึกข้อความส่งหน่วยงานอื่นออกใบเสร็จ)
- ผู้บริจาคมี **2 track**: (1) ต้องการลดหย่อนภาษี (2) ไม่ต้องการลดหย่อนภาษี
- กด "บันทึกการบริจาค" แล้ว **ส่งอีเมลขอบคุณทันที**
- หน้าแอดมินต้องได้ **แบบฟอร์มการรับบริจาค + สลิปที่ผู้บริจาคแนบ** (พิมพ์/PDF เพื่อแนบบันทึกข้อความ)

## 2. คำตัดสินสถาปัตยกรรม (เอกฉันท์ทั้งทีม)

**Option 3: Hybrid** — repo เดียว, Firebase project/DB เดียว แต่แยก
- **Frontend:** Vite Multi-Page (`index.html` = ทุนนิสิต, `donate/index.html` = ผู้บริจาค) ผ่าน `build.rollupOptions.input` (`vite.config.ts` มี `base: './'` อยู่แล้ว → ใช้บน GitHub Pages ได้) เหตุผล: OG meta แยกสำหรับแชร์ LINE/Facebook, bundle เบา, ไม่ดึง listener `public_applications`
- **Backend:** Bounded collections + `allow write: if false` ทุกอย่างของบริจาค (เขียนผ่าน callable เท่านั้น) + แยกสิทธิ์ custom claims
- **ไม่เลือก** monolith (แท็บที่ 7 ใน `App.tsx`: UX สับสน, dock ล้น, role เดียวเห็น PII ภาษีผู้บริจาค) และ **ไม่เลือก** แยก 2 repo/2 project (ไม่มีการต่อ API กับการเงินอยู่แล้ว → แค่เพิ่มภาระ + ยอดไม่ตรงกัน)
- **1 Named DB ไม่ใช่ 2:** transaction ข้าม DB ไม่ได้ ต้องการตัดยอด `fund → allocation → awardedAmount` แบบ atomic
- ระยะยาวแนะนำย้ายไป Firebase project ทางการของคณะ (Blaze) — โปรเจกต์ปัจจุบันมาจาก AI Studio

## 3. Phase 0 — แก้ของเดิมก่อน (เป็น prerequisite ก่อนรับเงินจริง)

### 🔴 Critical
| # | ปัญหา | ที่อยู่ | วิธีแก้ที่เสนอ |
|---|---|---|---|
| C1 | `bootstrapFirstAdmin`: ใครก็ได้ที่ email verified ยึด admin ได้ถ้ายังไม่มี marker; ไม่อยู่ใน transaction; `setCustomUserClaims` เขียนทับ claims เดิม; ไม่มี App Check; `firestore.rules` ให้ admin เขียน/ลบ `system_metadata` ตรงๆ → ลบ marker แล้วยึดซ้ำได้ | `functions/src/index.ts:175-197`, `firestore.rules:29-31` | allowlist อีเมล/โดเมน `@nu.ac.th` หรือ secret, ใช้ `transaction.create(marker)`, merge claims, `enforceAppCheck`, ตั้ง `system_metadata` เป็น `write: if false`; ป้องกัน self-lockout + `revokeRefreshTokens` ตอนถอนสิทธิ์ใน `setAdminClaim` |
| C2 | `updateApplication` ไม่มี validation เลย + ใช้ `set(..., {merge:true})` ขณะที่ client ตัดค่า `undefined` ทิ้ง (`sanitizeForFirestore`) → ลบ `awardedAmount/reviewerNotes/finalRank` ไม่ได้; ไม่ fallback id `APP-` → `not-found`; UI กลืน error แล้วยังขึ้น "สำเร็จ" | `index.ts:222-241`, `firebaseService.ts:62-74,116-118,202-207`, `ReviewerDashboard.tsx:481-499,837-858`, `AdminEditApplicantModal.tsx:79-85` | allowlist ฟิลด์ที่แอดมินแก้ได้ + enum/ช่วงค่า, ใช้ `FieldValue.delete()` สำหรับ clear, fallback id เก่า, throw/แสดง error จริง |
| C3 | `getApplicationStatus` คืน `id` (มี `submissionToken`) เมื่อค้นด้วย `studentId` → นำไปอ่าน `public_applications/{id}` (read เปิดสาธารณะ) → จับคู่ studentId↔ชื่อได้; คืน `awardedAmount` โดยไม่เช็ก status; `PrivacyNotice.tsx` สัญญาว่าไม่เปิดเผยแต่ระบบเปิด `fullName` สาธารณะ และไม่ระบุข้อมูลสุขภาพ (ม.26 PDPA) | `index.ts:153-173,37-50`, `firestore.rules:19-21`, `PrivacyNotice.tsx:39-65` | อย่าคืน doc id ให้ผู้ถาม, เช็ก `status==='awarded'`, ทบทวนว่า public projection ควรมี `fullName` ตั้งแต่ submitted หรือไม่ (ตัดสินใจกับผู้ใช้), แก้ข้อความ PDPA |
| C4 | Rules of Hooks: early `return null` ก่อน hooks | `AdminEditApplicantModal.tsx:57-62`, `ApplicationSlipModal.tsx:160-171` | ย้าย return หลัง hooks |
| C5 | ชื่อภาควิชาไม่ตรง (`'ภาควิชาจิตวิทยา'` vs `'จิตวิทยา'`) → filter ได้ 0 และแก้ข้อมูลแล้วค่าเพี้ยน | `scholarshipData.ts:16-22` vs `ApplicantListSection.tsx:45-60`, `AdminEditApplicantModal.tsx:26-32`, `StatusTracker.tsx:168` | ใช้ `OFFICIAL_DEPARTMENTS_2569` เป็น source เดียว |

### 🟠 High
- **H1** `submitApplication` ไม่เช็ก `systemPhase==='open'` ฝั่ง server; ไม่กันซ้ำ `(academicYear, studentId)`; `getApplicationStatus` query `studentId` ไม่กรองปี/ไม่ orderBy; `createdAt` เชื่อ client (`index.ts:81-103,158-160`, `validation.ts:17-21`)
- **H2** Client เขียนตรงข้าม callable/audit ได้: `public_applications`, `system_metadata`, `timeline_configs` (`saveTimelineConfigOnline` ใช้ `setDoc`); `validTimelineConfig` ไม่ตรวจสมาชิก array; `writeAuditLog` กลืน error + ใช้ `Date.now()` (`firestore.rules`, `firebaseService.ts:276-286`, `index.ts:27-35`)
- **H3** `clearApplications` ไม่กรองปี/ไม่มี confirm (`index.ts:132-151`)
- **H4 โควตา/ขนาด:** `App.tsx:111-120` เปิด `onSnapshot` ทุกแท็บทั้งที่คำนวณ `needsApplications` แล้ว (บรรทัด 66) · ไฟล์แนบ base64 ใน Firestore doc (สูงสุด ~850 KB/ใบ) · IndexedDB เขียนอย่างเดียวไม่เคยอ่านและเปิด connection ไม่ปิด (`offlineStorage.ts:18-105`) · `submitApplicationOnline` เก็บ PII+ไฟล์ลง localStorage บนเครื่องนิสิต (`firebaseService.ts:196`)
- **UX/logic:** ข้อมูลผู้ได้ทุนรั่วก่อนกด "เผยแพร่" (`AnnouncementsSection.tsx`, `StatusTracker.tsx` ไม่เช็ก `systemPhase`) · public list คะแนนเป็น default 34 ทุกคน เรียงไม่ตรงกับแอดมิน · `StatusTracker.tsx:34-36` ไม่ lookup จาก `initialQuery` → ขึ้น "ไม่พบใบสมัคร" ทันทีหลังสมัคร · `AdminEditApplicantModal.tsx:300-319` รายได้/สถานภาพเป็น free text → คะแนนหลุดเป็น default · `normalizeTimelineConfig` (`scholarshipData.ts:626-721`) เขียนทับกำหนดการที่แอดมินแก้ · ปุ่ม Demo Auto-Fill บนฟอร์มจริง (`ScholarshipForm.tsx:503-513`)

### 🟡 Scoring (100 คะแนน) ใน `scholarshipData.ts`
- `accommodationScore` (253-265) คำนวณแต่ไม่รวม `totalScore`
- ตัวเลือกตกหล่น: พี่น้อง `3 คน`, รายได้ `60,000`/`330,000`, ค่าใช้จ่าย `6,000`
- `criteriaNote` รายได้ `90,000-119,999` แสดงผิดเป็น 120,000-179,999 (346-351)
- UI อธิบายสูตรไม่ตรง: `ReviewerDashboard.tsx:1756-1758` (สูตรเก่า 7 มิติ), `ScoringCriteriaModal.tsx:118,339`, `ItemizedScoreModal.tsx:421-450` (7 หมวดรวม 95)
- ฟิลด์ว่างได้ default รวม 34/100 แทน 0 · ข้อ 24–26 ตรวจแค่ความยาว `reasonForApplying` · note เท็จเมื่อว่าง (509,515) · 'อื่น ๆ' สมรสได้ 2 พร้อม note ผิด
> **ต้องถามผู้ใช้/คณะกรรมการ** ว่าเกณฑ์ที่ถูกคือแบบไหนก่อนแก้สูตร อย่าเดาเอง

### 🟡 Export / Build / CI
- CSV: escape `"` แค่ 4 คอลัมน์สุดท้ายจาก 46+, ไม่กัน formula injection (`ReviewerDashboard.tsx:669-722,925-951`), ไม่ `revokeObjectURL`
- `pdfExport.ts:29-74`: `html2canvas` ไม่รองรับสี `oklch()` ของ Tailwind v4, หั่นหน้า A4 ผ่ากลางบรรทัด, ชื่อไฟล์ชน (ใบสมัคร vs ใบคะแนน)
- `ApplicationSlipModal.tsx:266`, `ItemizedScoreModal.tsx:121`: ใส่ชื่อใน `<title>` ไม่ escape (XSS) + `setTimeout` คงที่ก่อน `print()`
- `pdfRenderer.ts:53`: `cMapUrl` pdfjs@4.0.379 แต่ติดตั้ง ^6.4.299
- `dateUtils.ts:97-106`: parse `new Date()` ก่อน regex `DD/MM/YYYY` → วันที่ไทยตีเป็น MM/DD
- CI ไม่ build/type-check `functions/` (`tsconfig.json:27` exclude, `deploy.yml`), ไม่มี rules emulator test (ทดสอบด้วย regex+`node:vm`), ไม่มี `firestore.indexes.json`/`storage.rules`, `testConnection()` อ่าน doc ที่ rules บล็อก
- Dead code: `untitled.tsx`, `SubmissionSuccessModal.tsx` (ไม่ถูก import), deps ไม่ใช้ (`@google/genai`, `docx`, `dotenv`, `express`, `motion`, `@types/express`, `tsx`, `autoprefixer`), vite/plugins อยู่ผิดหมวด, lockfile ซ้ำ (`bun.lock` + `package-lock.json`), `index.html:6-9` ยังเป็นปี 2568, `CLAUDE.md` หัวข้อ Auth ล้าสมัย
- ไม่มี routing/code-splitting (`App.tsx:23-33,51-54`)

## 4. Phase 2 — ระบบบริจาค (พิมพ์เขียว)

### Roles (custom claims)
`admin` (super) · `donation_admin` (อ่าน donations/tax details/slip, พิมพ์, เปลี่ยนสถานะ) · `scholarship_admin` (คัดกรอง/จัดสรรทุน แต่อ่านเลข 13 หลักผู้บริจาคไม่ได้)

### Collections
- `scholarship_funds/{fundId}`: `title, fundType(general_pool|named_fund), restrictedDepartment?, targetAmount, initialCarryOverAmount, totalConfirmedAmount, allocatedAmount, confirmedDonorCount, receivingAccountDisplay{bankName,accountName,accountNumber,qrImageStoragePath?}, status, createdAt, updatedAt`
- `donations/{id}`: `referenceCode, submissionToken(UUID idempotency), fundId, academicYear, taxTrack('tax_deduction'|'no_tax_deduction'), donorDisplayName, isAnonymousPublic, donorEmail(required ทั้ง 2 track), donorPhone?(track1 required), alumniNote?, wishMessage?, amount, amountThaiText(server คำนวณ), transferDate, transferTime, slipStoragePath, slipMimeType, slipFileSize, slipSha256, thankYouEmailStatus(pending|sending|sent|failed), workflowStatus(submitted|verified_in_faculty|memo_forwarded|rejected), isCountedInFundPool, internalMemoRef?, memoForwardedAt?, staffNotes?, reviewedByEmail?, pdpaConsent, createdAt, updatedAt`
- `donation_tax_details/{id}` — **เฉพาะ track 1**: `entityType, taxReceiptName, taxId(13 หลัก+checksum), receiptDeliveryAddress, phone, deliveryPreference`. Track 2 ต้อง reject ถ้าส่ง taxId/ที่อยู่มา. ห้าม cache ลง localStorage/IndexedDB. อ่านได้เฉพาะ `donation_admin`/`admin`. ทุกการเปิดอ่าน/พิมพ์ต้องลง audit (transactional) + มี job mask เลขหลังสิ้นปีงบ/ส่งบันทึกข้อความ
- `used_slip_hashes/{sha256}` (Functions only), `fund_allocations/{id}`, `public_fund_summaries/{fundId}` (1 doc/กองทุน, public read, ไม่มี PII นิสิต), `public_recent_donations/{id}` (เฉพาะ verified/memo_forwarded; anonymous → "ผู้มีจิตศรัทธา")
- ทุก collection บริจาค: `allow write: if false`; audit log ใช้ `FieldValue.serverTimestamp()` และห้าม `.catch(()=>{})` (เขียนใน transaction เดียวกับธุรกรรม)

### สลิป
อย่าใช้ base64 ใน Firestore → **Firebase Storage** (เพิ่ม `storage` + `storage.rules` ใน `firebase.json`, read เฉพาะ donation_admin). Flow: `createSlipUploadUrl` (signed URL 10 นาที, jpeg/png ≤3MB, client ย่อ ≤1600px) → `staging_slips/` → `submitDonation` ตรวจ magic bytes + SHA-256 + ย้ายไป `donation_slips/{year}/{id}.{ext}`. ตั้ง CORS bucket ให้โหลดด้วย `getBlob()` ลงหน้าพิมพ์

### Cloud Functions (`functions/src/donations.ts`)
1. `createSlipUploadUrl` (public, App Check, rate limit)
2. `submitDonation` (public, App Check) — validate 2-track, checksum 13 หลัก, magic bytes/hash, transaction เขียน donations(+tax details) + audit
3. `sendImmediateDonationThankYouEmail` — `onDocumentCreated`, **ต้องระบุ `database: databaseId` และ `region`** (เหมือน `syncPublicApplication` `index.ts:67-71`) ไม่งั้นฟัง `(default)` DB แล้วไม่ส่ง; transaction lock `pending→sending` กันส่งซ้ำตอน retry; ส่งผ่าน Nodemailer (Google Workspace `@nu.ac.th`) หรือ Resend ด้วย `defineSecret`
4. `resendDonationThankYouEmail` (donation_admin)
5. `updateDonationWorkflowStatus` (donation_admin) — transaction + `isCountedInFundPool` กันบวกยอดซ้ำ, rejected หักยอดคืน, ไม่มี hard delete (void เท่านั้น)
6. `allocateScholarshipFromFund` (scholarship_admin) + `syncPublicFundSummary` — แทน `budgetPool` ใน `ReviewerDashboard.tsx:388` (ตอนนี้เก็บใน localStorage)

### อีเมลขอบคุณ — กันสแปม/relay abuse
App Check · ต้องมีสลิปจริง (magic bytes + hash ไม่ซ้ำ) · rate limit ต่อ IP **30/ชม.** (NAT wifi มหาวิทยาลัย — 5 จะบล็อกคนในงาน), ต่ออีเมลปลายทาง 2/ชม. & 5/วัน, global 120/ชม. · ห้ามใส่ `wishMessage`/ที่อยู่ในอีเมล · `sanitizeForEmailText()` ตัด CRLF, escape HTML, reject URL/@/โดเมน, ≤80 ตัวอักษร · ไม่แนบสลิปกลับ · validate รูปแบบอีเมล
เนื้อหา: track 1 ระบุว่า "คณะได้รับข้อมูลแล้ว จะทำบันทึกข้อความส่งกองคลังเพื่อออกใบเสร็จ — อีเมลนี้ไม่ใช่ใบเสร็จราชการ"; track 2 ขอบคุณ + ระบุว่าไม่ขอลดหย่อนภาษี

### หน้าแอดมิน: `DonationIntakePrintModal.tsx` (A4 หน้าเดียว)
หัว: ชื่อฟอร์ม/หน่วยงาน, รหัสอ้างอิง, วันเวลา, ช่องเลขที่บันทึกข้อความ, checkbox track · ตารางผู้บริจาค (track 1: ประเภท/ชื่อออกใบเสร็จ/เลข 13 หลักจัดช่อง/ที่อยู่/ช่องทางรับเอกสาร; track 2: "ไม่ประสงค์ขอลดหย่อนภาษี") + ยอด + ตัวอักษรไทย · รูปสลิปในหน้าเดียวกัน (`max-height:125mm; object-fit:contain`) · ช่องลงนามผู้ตรวจ
ทำให้ถูกต้อง: `escapeHtml` ทุกค่า, รอ `document.fonts.ready` + `img.decode()` ก่อน `print()`, ใช้สี hex (เลี่ยง oklch), ชื่อไฟล์ `แบบฟอร์มรับบริจาค_<ref>_<name>.pdf`, มี **batch print** (เลือกหลายรายการ → พิมพ์ชุด + ผูก `internalMemoRef` + ตั้ง `memo_forwarded`)
โหลดผ่าน `React.lazy` แยกจาก `ReviewerDashboard.tsx` (อย่าทำให้ไฟล์ 2,448 บรรทัดโตขึ้น)

### Roadmap
- **0 (ก่อนทุกอย่าง):** C1–C5, H1–H4 ที่เกี่ยวกับความปลอดภัย, build `functions/` + rules emulator test ใน CI, ลบ dead code, ถอด listener ที่ไม่จำเป็น
- **2A (สัปดาห์ 1–2):** MPA `/donate/`, Storage+rules, 2-track form, submit/slip/email/anti-abuse, หน้าแอดมิน + print modal
- **2B (3–4):** batch memo, `internalMemoRef`, เชื่อม fund pool กับ `ReviewerDashboard`
- **2C (5–6):** impact dashboard ไร้ PII, named funds

## 5. Acceptance criteria ขั้นต่ำ
- `npm run lint`, `npm run build`, `npm --prefix functions run build`, `node --test tests/*.cjs` ผ่านทั้งหมด (เพิ่ม test ใหม่ใน `tests/*.cjs` + rules emulator tests)
- Track 2 ส่ง taxId/ที่อยู่แล้วถูก reject; Track 1 checksum ผิดถูก reject
- ส่งสลิปซ้ำ (hash เดิม) ถูก reject; retry ด้วย token เดิมไม่สร้างซ้ำและไม่ส่งอีเมลซ้ำ
- `scholarship_admin` อ่าน `donation_tax_details` / สลิปไม่ได้ (ทดสอบด้วย emulator)
- เปลี่ยน workflowStatus ซ้ำไม่บวกยอดกองทุนเบิ้ล; rejected หักคืน
- หน้า `/donate/` ไม่ subscribe `public_applications`; อ่านแค่ `public_fund_summaries`
- ฟอร์มพิมพ์ออก A4 หน้าเดียวพร้อมสลิป ทั้งปุ่มพิมพ์และดาวน์โหลด PDF

## 6. คำถามที่ต้องถามผู้ใช้ก่อนลงมือ
1. เกณฑ์คะแนนที่ถูกต้อง (ข้อ scoring ด้านบน) และจะให้ฟิลด์ว่างได้ 0 หรือ default
2. `public_applications` ควรแสดงชื่อ-สกุลตั้งแต่สถานะ submitted หรือเฉพาะ eligible/awarded (PDPA)
3. จะย้ายไป Firebase project ทางการของคณะเมื่อไร (Blaze จำเป็นสำหรับ Storage + ส่งอีเมลออกนอก)
4. ช่องทางส่งอีเมล: Google Workspace `@nu.ac.th` SMTP หรือ Resend
5. ข้อมูลบัญชี/QR รับบริจาคทางการ และชื่อหน่วยงานที่ใช้บนหัวฟอร์มพิมพ์

## 7. ข้อควรระวัง
- รีวิวนี้ยังไม่ได้รันแอปจริง/ไม่ได้ทดสอบ emulator — ยืนยันบั๊กด้วยการรันก่อนแก้ถ้าไม่แน่ใจ
- `functions/src/index.ts` ใช้ named DB ต้องส่ง `databaseId` ให้ทุก trigger ใหม่
- ห้าม commit ค่า secret (SMTP/Resend) ลง repo; ใช้ `defineSecret`
- `firebase-applet-config.json` มี apiKey/recaptcha site key (เป็น public client config ปกติ แต่ต้องเปิด App Check enforcement ที่ Console ทั้ง Firestore/Functions ให้ครบ — `CLAUDE.md` ระบุว่ายังค้าง)
