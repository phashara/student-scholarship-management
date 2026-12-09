# Handoff: Phase 0 → Codex

วันที่: 2026-12-09
ที่มา: `docs/HANDOFF.md` (ผลรีวิว read-only จากทีม swarm 3 คน + verifier)
คู่กับ: `docs/superpowers/specs/2026-12-09-donation-system-design.md` (งานบริจาค — ไม่ใช่ขอบเขตของคุณ)

---

## 0. บริบทการแบ่งงาน

งานแยกเป็นสองฝ่าย ทำขนานกันใน repo เดียว

| | ขอบเขต |
|---|---|
| **คุณ (Codex)** | Phase 0 — แก้บั๊กระบบรับสมัครทุนเดิมทั้งหมด |
| Claude | Phase 2A — ระบบรับบริจาคใหม่ (`donations.ts`, `donate/`, `src/donation/**`) |

**งานชิ้นแรกสุดของคุณกั้นงานอีกฝ่ายอยู่** — ดูข้อ 1 ทำให้เสร็จแล้ว merge ขึ้น main ก่อน จะปลดล็อกส่วนสิทธิ์ของระบบบริจาค

ทุกข้อในเอกสารนี้ถูกตรวจกับโค้ดจริงแล้ว เลขบรรทัดอ้างอิง commit `2e74fb6` — `grep` ยืนยันก่อนแก้ ไฟล์อาจขยับ

---

## 1. 🔴 ลำดับที่ 1 — C1 + โมเดล claims (บล็อกงานอีกฝ่าย)

### 1.1 ช่องโหว่ที่ต้องปิด

`functions/src/index.ts:175-197` — `bootstrapFirstAdmin`

ยืนยันแล้วจากโค้ดจริง ปัญหาต่อเนื่องกันเป็นลูกโซ่:
1. ใครก็ได้ที่ `email_verified === true` ยึด admin ได้ถ้ายังไม่มี marker
2. `existing.get()` แล้ว `marker.set()` **ไม่อยู่ใน transaction** → race condition ยึดพร้อมกันได้
3. `setCustomUserClaims(uid, { admin: true })` **เขียนทับ claims เดิมทั้งหมด**
4. **ไม่มี `enforceAppCheck`** ทั้งที่ callable อื่นมี (เทียบ `index.ts:222`)
5. `firestore.rules:29-31` — `match /system_metadata/{documentId} { allow read, write: if isAdmin(); }` → admin ลบ marker แล้วยึดซ้ำได้

### 1.2 สิ่งที่ต้องทำ

- allowlist อีเมล/โดเมน `@nu.ac.th` หรือ bootstrap secret ผ่าน `defineSecret`
- `transaction.create(marker)` — `create` ไม่ใช่ `set` เพื่อให้ล้มถ้ามีอยู่แล้ว
- merge claims ไม่เขียนทับ (ดูข้อ 1.3)
- เพิ่ม `enforceAppCheck: true`
- `firestore.rules`: `system_metadata` เป็น **`allow read: if isAdmin(); allow write: if false;`**
- `setAdminClaim` (`index.ts:199+`): กัน self-lockout (admin คนสุดท้ายถอนสิทธิ์ตัวเองไม่ได้) + `revokeRefreshTokens(uid)` ตอนถอนสิทธิ์

### 1.3 สัญญาที่อีกฝ่ายต้องใช้ — ต้องส่งมอบตามนี้

ระบบบริจาคต้องการ 3 claims บน token เดียวกัน ตอนนี้ `setAdminClaim` เขียน `{admin: true}` ทับเสมอ ซึ่งใช้ไม่ได้

```ts
// claims ที่ต้องรองรับ — เป็น key แยกกันบน token เดียว
type RoleClaims = {
  admin?: true;              // super: ทุกอย่าง + ให้สิทธิ์ผู้อื่น
  donation_admin?: true;     // อ่าน donations + ข้อมูลภาษี + สลิป + พิมพ์ + แก้ + เปลี่ยนสถานะ
  scholarship_admin?: true;  // คัดกรอง/จัดสรรทุน — ห้ามอ่านข้อมูลภาษีผู้บริจาค
};
```

**ข้อกำหนดของฟังก์ชันให้สิทธิ์** (ชื่อเสนอ `setRoleClaims` แทน/ครอบ `setAdminClaim`)

1. อ่าน claims เดิมด้วย `getAuth().getUser(uid)` แล้ว **merge** — `{...existing, ...changes}` ห้ามเขียนทับทั้งก้อน
2. ตอนถอนสิทธิ์ให้ **ลบ key ออก** ไม่ใช่ตั้ง `false` — เพื่อให้ `token.donation_admin !== true` ใช้ได้ตรงไปตรงมาทั้งใน rules และ functions
3. `revokeRefreshTokens(uid)` ทุกครั้งที่ถอนสิทธิ์ ไม่งั้น token เดิมยังใช้ได้อีกถึง 1 ชม.
4. กัน self-lockout: admin คนสุดท้ายถอน `admin` ของตัวเองไม่ได้
5. audit ทุกการให้/ถอนสิทธิ์
6. เฉพาะ `admin` เรียกได้

**helper ที่ต้องมีใน `firestore.rules`** — อีกฝ่ายจะเรียกใช้ ขอให้ตั้งชื่อตามนี้

```
function isAdmin() { return request.auth.token.admin == true; }
function isDonationAdmin() { return request.auth.token.donation_admin == true || isAdmin(); }
function isScholarshipAdmin() { return request.auth.token.scholarship_admin == true || isAdmin(); }
```

**ถ้าคุณไม่ส่งมอบฟังก์ชันนี้** อีกฝ่ายต้องเพิ่ม `setDonationRoleClaim` เอง ซึ่งแปลว่าต้องแตะ `index.ts` ที่เป็นไฟล์ของคุณ → ชนกันแน่ **กรุณายืนยันกลับว่าจะทำหรือไม่ทำ**

---

## 2. 🔴 Critical ที่เหลือ

### C2 — `updateApplication` ไม่มี validation เลย
`functions/src/index.ts:222-241`

ยืนยันแล้ว: รับ `request.data.application` เป็น object ดิบ เช็กแค่ `id` แล้ว `ref.set(clean, { merge: true })`

- allowlist ฟิลด์ที่แอดมินแก้ได้ + ตรวจ enum/ช่วงค่า ไม่รับ object ดิบ
- client ตัดค่า `undefined` ทิ้งที่ `sanitizeForFirestore` (`firebaseService.ts:62-74`) บวกกับ `merge: true` → **ลบ `awardedAmount`/`reviewerNotes`/`finalRank` ไม่ได้เลย** ต้องใช้ `FieldValue.delete()`
- ไม่ fallback id เก่ารูปแบบ `APP-` → `not-found`
- UI กลืน error แล้วยังขึ้น "สำเร็จ" (`ReviewerDashboard.tsx:481-499,837-858`, `AdminEditApplicantModal.tsx:79-85`) → throw/แสดง error จริง

### C3 — `getApplicationStatus` รั่วข้อมูล
`functions/src/index.ts:153-173`

ยืนยันแล้ว: คืน `id: doc.id` ซึ่งเป็น doc id ที่มี `submissionToken` เมื่อค้นด้วย `studentId` → นำไปอ่าน `public_applications/{id}` ที่ `firestore.rules:19-21` เปิด `allow read: if true` → **จับคู่ studentId ↔ ชื่อ-สกุลได้** และคืน `awardedAmount` โดยไม่เช็ก `status`

- อย่าคืน doc id ให้ผู้ถาม
- คืน `awardedAmount` เฉพาะเมื่อ `status === 'awarded'`
- `PrivacyNotice.tsx:39-65` สัญญาว่าไม่เปิดเผยข้อมูล แต่ระบบเปิด `fullName` สาธารณะ และไม่ระบุการเก็บข้อมูลสุขภาพ (PDPA ม.26) → แก้ข้อความ
- **ว่า `public_applications` ควรมี `fullName` ตั้งแต่ `submitted` หรือเฉพาะ `eligible`/`awarded` → ต้องรอผู้ใช้ตัดสิน** (ข้อ 7.1)

### C4 — Rules of Hooks
`AdminEditApplicantModal.tsx:57-62`, `ApplicationSlipModal.tsx:160-171`

ยืนยันแล้ว: `if (!isOpen || !application) return null;` อยู่**ก่อน** `useState` ทั้ง 4 ตัว → ย้าย return ไปหลัง hooks ทั้งหมด

### C5 — ชื่อภาควิชาไม่ตรงกัน
ยืนยันแล้ว: `scholarshipData.ts:16-22` มี `OFFICIAL_DEPARTMENTS_2569 = ['จิตวิทยา', ...]` แต่ `ApplicantListSection.tsx:47` และ `AdminEditApplicantModal.tsx:27` ใช้ `'ภาควิชาจิตวิทยา'` → filter ได้ 0 รายการ และแก้ข้อมูลแล้วค่าเพี้ยน

→ ใช้ `OFFICIAL_DEPARTMENTS_2569` เป็น source เดียว แก้ `StatusTracker.tsx:168` ด้วย

---

## 3. 🟠 High

- **H1** `submitApplication` ไม่เช็ก `systemPhase === 'open'` ฝั่ง server · ไม่กันซ้ำ `(academicYear, studentId)` · `getApplicationStatus` query `studentId` ไม่กรองปี/ไม่ `orderBy` · `createdAt` เชื่อ client → ใช้ `serverTimestamp()` (`index.ts:81-103,158-160`, `validation.ts:17-21`)
- **H2** client เขียนตรงข้าม callable/audit ได้: `public_applications`, `system_metadata`, `timeline_configs` (`saveTimelineConfigOnline` ใช้ `setDoc` — `firebaseService.ts:276-286`) · `validTimelineConfig` ไม่ตรวจสมาชิก array · **`writeAuditLog` (`index.ts:30-35`) ใช้ `Date.now()` และ `.catch(() => {})` กลืน error** → `serverTimestamp()` + ห้ามกลืน error + เขียนใน transaction เดียวกับธุรกรรม
- **H3** `clearApplications` (`index.ts:132-151`) ไม่กรองปี ไม่มี confirm
- **H4 โควตา/ขนาด** `App.tsx:111-120` เปิด `onSnapshot` ทุกแท็บทั้งที่คำนวณ `needsApplications` ไว้แล้วที่บรรทัด 66 · ไฟล์แนบ base64 ใน Firestore doc (ชน ~850KB/ใบ) · `offlineStorage.ts:18-105` IndexedDB เขียนอย่างเดียวไม่เคยอ่าน และเปิด connection ไม่ปิด · `firebaseService.ts:196` เก็บ PII + ไฟล์ลง localStorage บนเครื่องนิสิต
- **UX/logic** ข้อมูลผู้ได้ทุนรั่วก่อนกด "เผยแพร่" (`AnnouncementsSection.tsx`, `StatusTracker.tsx` ไม่เช็ก `systemPhase`) · public list คะแนน default 34 ทุกคน เรียงไม่ตรงกับแอดมิน · `StatusTracker.tsx:34-36` ไม่ lookup จาก `initialQuery` → ขึ้น "ไม่พบใบสมัคร" ทันทีหลังสมัคร · `AdminEditApplicantModal.tsx:300-319` รายได้/สถานภาพเป็น free text → คะแนนหลุดเป็น default · `normalizeTimelineConfig` (`scholarshipData.ts:626-721`) เขียนทับกำหนดการที่แอดมินแก้ · ปุ่ม Demo Auto-Fill บนฟอร์มจริง (`ScholarshipForm.tsx:503-513`)

---

## 4. 🟡 Scoring — ห้ามแก้สูตรก่อนได้คำตอบจากคณะกรรมการ

ยืนยันแล้ว: `accommodationScore` คำนวณที่ `scholarshipData.ts:254-264` และ return ที่ 528 แต่ **ไม่เข้า `totalScore`**

ที่เหลือจากรีวิว
- ตัวเลือกตกหล่น: พี่น้อง `3 คน`, รายได้ `60,000`/`330,000`, ค่าใช้จ่าย `6,000`
- `criteriaNote` รายได้ `90,000-119,999` แสดงผิดเป็น `120,000-179,999` (`scholarshipData.ts:346-351`)
- UI อธิบายสูตรไม่ตรงโค้ด: `ReviewerDashboard.tsx:1756-1758` (สูตรเก่า 7 มิติ), `ScoringCriteriaModal.tsx:118,339`, `ItemizedScoreModal.tsx:421-450` (7 หมวดรวม 95 ไม่ใช่ 100)
- ฟิลด์ว่างได้ default รวม 34/100 แทน 0
- ข้อ 24–26 ตรวจแค่ความยาว `reasonForApplying`
- note เท็จเมื่อค่าว่าง (`scholarshipData.ts:509,515`)
- `'อื่น ๆ'` สมรสได้ 2 คะแนนพร้อม note ผิด

**แก้ได้เลยโดยไม่ต้องถาม:** `criteriaNote` ที่แสดงช่วงผิด และข้อความ UI ที่อธิบายสูตรไม่ตรงโค้ด — สองอย่างนี้เป็นการแสดงผลผิดล้วน ๆ ไม่ใช่การเปลี่ยนเกณฑ์

**ห้ามแตะจนได้คำตอบ:** `accommodationScore` เข้า total หรือไม่ · ตัวเลือกที่ตกหล่นควรได้กี่คะแนน · ฟิลด์ว่างได้ 0 หรือ default (ข้อ 7.1)

---

## 5. 🟡 Export / Build / CI / Dead code

- **CSV** `ReviewerDashboard.tsx:669-722,925-951` escape `"` แค่ 4 คอลัมน์สุดท้ายจาก 46+ · ไม่กัน formula injection (`=`, `+`, `-`, `@` นำหน้า) · ไม่ `revokeObjectURL`
- **PDF** `pdfExport.ts:29-74` `html2canvas` ไม่รองรับสี `oklch()` ของ Tailwind v4 · หั่นหน้า A4 ผ่ากลางบรรทัด · ชื่อไฟล์ชนกันระหว่างใบสมัครกับใบคะแนน
- **print XSS** `ApplicationSlipModal.tsx:266`, `ItemizedScoreModal.tsx:121` ใส่ชื่อดิบใน `<title>` ไม่ escape + `setTimeout` คงที่ก่อน `print()` → `escapeHtml` ทุกค่า + รอ `document.fonts.ready` และ `img.decode()`
- `pdfRenderer.ts:53` `cMapUrl` ชี้ pdfjs@4.0.379 แต่ติดตั้ง `^6.4.299`
- `dateUtils.ts:97-106` parse `new Date()` ก่อน regex `DD/MM/YYYY` → วันที่ไทยตีเป็น MM/DD
- **CI** `.github/workflows/deploy.yml` และ `validate.yml` ไม่ build/type-check `functions/` (`tsconfig.json:27` exclude ไว้) · ไม่มี rules emulator test (ทดสอบด้วย regex + `node:vm`) · ไม่มี `firestore.indexes.json`/`storage.rules` · `testConnection()` อ่าน doc ที่ rules บล็อก
- **Dead code** `untitled.tsx`, `SubmissionSuccessModal.tsx` (ไม่ถูก import) · deps ไม่ใช้ (`@google/genai`, `docx`, `dotenv`, `express`, `motion`, `@types/express`, `tsx`, `autoprefixer`) · `vite`/plugins อยู่ใน `dependencies` ควรเป็น `devDependencies` · lockfile ซ้ำ (`bun.lock` + `package-lock.json`) · `index.html:6-9` ยังเป็นปี 2568 · `CLAUDE.md` หัวข้อ Auth ล้าสมัย (บอก "No custom claims yet" แต่ Phase 1 ทำแล้ว)
- ไม่มี routing/code-splitting (`App.tsx:23-33,51-54`)

---

## 6. ขอบเขตไฟล์ และกฎกันชน

### 6.1 ของคุณ — แก้ได้เต็มที่

`functions/src/index.ts` · `functions/src/validation.ts` · `index.html` · `src/App.tsx` · `src/components/**` (ทั้งหมดที่มีอยู่) · `src/utils/**` · `src/data/scholarshipData.ts` · `src/services/firebaseService.ts` · `src/types.ts` · `tests/*.cjs` ที่มีอยู่ · `untitled.tsx` (ลบได้)

### 6.2 ของอีกฝ่าย — อย่าแตะ อย่าลบ

`functions/src/donations.ts` · `donate/**` · `src/donation/**` · `storage.rules` · `tests/donation-*.cjs` · `tests/rules/**`

ไฟล์เหล่านี้ยังไม่มีในตอนนี้ แต่จะโผล่มาระหว่างที่คุณทำงาน ถ้าเห็นแล้ว type error ชี้ไปที่ไฟล์พวกนี้ **แจ้งกลับ ไม่ต้องแก้ให้**

### 6.3 ไฟล์ที่ทับซ้อน — 7 จุด

`firestore.rules` · `functions/src/index.ts` · `vite.config.ts` · `firebase.json` · `package.json` · `.github/workflows/{validate,deploy}.yml` · `src/components/ReviewerDashboard.tsx`

**คุณมีสิทธิ์เต็มใน 7 จุดนี้** อีกฝ่ายจะแก้แบบเพิ่มต่อท้ายให้น้อยที่สุด และ rebase ทับงานคุณทุกครั้งที่คุณ merge

สิ่งที่อีกฝ่ายจะเพิ่มเข้าไป ให้เก็บไว้ตอน rebase อย่าลบ
| ไฟล์ | สิ่งที่อีกฝ่ายเพิ่ม |
|---|---|
| `vite.config.ts` | `build.rollupOptions.input` สำหรับ MPA (`donate/index.html`) |
| `firebase.json` | block `storage` |
| `firestore.rules` | บล็อก `match` ของ collection บริจาค ต่อท้าย + helper `isDonationAdmin()` / `isScholarshipAdmin()` |
| `package.json` | devDependency ของ rules emulator test + script ใหม่ |
| workflows | ขั้น build `functions/` + rules emulator test |
| `functions/src/index.ts` | บรรทัด `export` ของ `donations.ts` ที่ท้ายไฟล์ |

**คำขอเฉพาะ: ตอนลบ dependency ที่ไม่ใช้ในข้อ 5 กรุณาลบเฉพาะที่ระบุไว้ อย่า prune ทั้งไฟล์** devDependency ที่อีกฝ่ายเพิ่มเข้ามาจะหน้าตาเหมือน dep ที่ไม่มีใครใช้ เพราะมันถูกเรียกจาก test ที่คุณไม่ได้อ่าน

### 6.4 ลำดับการ merge

1. คุณทำข้อ 1 (C1 + claims) → merge ขึ้น main → **แจ้งอีกฝ่าย**
2. ที่เหลือของคุณ merge ได้ตามจังหวะของคุณ ไม่ต้องรอ
3. อีกฝ่าย rebase ทับทุกครั้งที่คุณ merge แล้วรัน test ชุดเต็ม

---

## 7. คำถามที่ต้องรอผู้ใช้ — อย่าเดา

### 7.1 สามข้อที่กั้นงานคุณอยู่

1. **เกณฑ์คะแนนที่ถูกต้อง** (ข้อ 4) — `accommodationScore` ควรเข้า `totalScore` หรือไม่ ตัวเลือกที่ตกหล่นควรได้กี่คะแนน และฟิลด์ว่างควรได้ `0` หรือ default ปัจจุบัน (รวม 34/100) · **ต้องถามคณะกรรมการทุน ไม่ใช่ผู้ใช้คนเดียว**
2. **`public_applications` ควรแสดงชื่อ-สกุลตั้งแต่สถานะ `submitted` หรือเฉพาะ `eligible`/`awarded`** (ข้อ C3) — เป็นการตัดสินเรื่อง PDPA ไม่ใช่เรื่องเทคนิค ตอนนี้ระบบเปิด `fullName` สาธารณะตั้งแต่ submitted สวนทางกับที่ `PrivacyNotice.tsx` สัญญาไว้
3. **จะย้ายไป Firebase project ทางการของคณะเมื่อไร** — ปัจจุบันเป็นโปรเจกต์จาก AI Studio ถ้าจะย้าย งาน CI/rules/secret ทั้งหมดต้องทำซ้ำ

ข้อ 1 และ 2 แก้อะไรไม่ได้เลยก่อนได้คำตอบ **ทำข้ออื่นไปก่อน อย่าเดาแล้วแก้**

### 7.2 ข้อที่ตกไปแล้ว

- ~~ช่องทางส่งอีเมล (Workspace SMTP หรือ Resend)~~ — **ตัดฟังก์ชันส่งอีเมลออกทั้งหมด** ผู้ใช้ตัดสินแล้ว ไม่มีอีเมลในระบบนี้
- ~~ข้อมูลบัญชี/QR และชื่อหน่วยงานบนหัวฟอร์ม~~ — กลายเป็นค่าที่แอดมินกรอกผ่านหน้าจัดการกองทุนของอีกฝ่าย ไม่ hardcode

---

## 8. Acceptance criteria ของ Phase 0

- `npm run lint` ผ่าน
- `npm run build` ผ่าน
- `npm --prefix functions run build` ผ่าน — **และ CI ต้องรันขั้นนี้ด้วย** (ตอนนี้ไม่รัน)
- `node --test tests/*.cjs` ผ่าน (baseline 60/60 + test ใหม่ของทุกข้อที่แก้)
- rules emulator test จริงแทน regex + `node:vm`
- C1: email ที่ไม่อยู่ใน allowlist เรียก `bootstrapFirstAdmin` → ถูกปฏิเสธ · ยิงพร้อมกัน 2 request → สำเร็จแค่ 1 · ลบ marker ไม่ได้แม้เป็น admin
- claims: ให้ `donation_admin` แล้ว `admin` เดิมไม่หาย (merge จริง) · ถอนสิทธิ์แล้ว key หายไปและ refresh token ถูก revoke
- C2: ส่งฟิลด์นอก allowlist → reject · เคลียร์ `awardedAmount` แล้วค่าหายจริง · error จาก server ขึ้นบน UI ไม่ขึ้น "สำเร็จ"
- C3: ค้นด้วย `studentId` แล้ว response ไม่มี doc id · `awardedAmount` ไม่ออกเมื่อ status ยังไม่ `awarded`
- C4: เปิด/ปิด modal ซ้ำ ๆ ไม่มี hooks warning
- C5: filter ภาควิชาได้ผลลัพธ์ตรงทุกภาควิชา
- H2: client เขียน `public_applications` / `system_metadata` / `timeline_configs` ตรงไม่ได้ (emulator) · `writeAuditLog` ล้มแล้วธุรกรรมล้มตาม
- CSV: ค่าที่มี `"`, `,`, newline และค่าที่นำหน้าด้วย `=`/`+`/`-`/`@` export ออกมาถูกต้องและไม่เป็นสูตร
