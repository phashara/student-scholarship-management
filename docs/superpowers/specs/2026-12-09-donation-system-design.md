# Design: ระบบรับบริจาคทุนการศึกษา (Phase 2A)

วันที่: 2026-12-09
สถานะ: รออนุมัติ
ขอบเขตนี้: **2A เท่านั้น** (ตั้งค่ากองทุน → รับบริจาค → ตรวจ/แก้สลิป → พิมพ์แบบฟอร์มแนบบันทึกข้อความ)
ไม่อยู่ในขอบเขตนี้: 2B (batch memo, เชื่อม fund pool กับ `ReviewerDashboard`), 2C (donor wall, impact dashboard, named funds)

---

## 1. เจตนาและเหตุผล

คณะสังคมศาสตร์ มหาวิทยาลัยนเรศวร ต้องการรับบริจาคเงินเข้ากองทุนทุนการศึกษาผ่านช่องทางออนไลน์ ปัจจุบันไม่มีระบบรองรับเลย

เหตุผลที่ต้องมีระบบ ไม่ใช่เพื่อ "ทำการเงิน" แต่เพื่อ **ลดงานเอกสารของเจ้าหน้าที่** ขั้นตอนจริงที่คณะทำอยู่คือ: ผู้บริจาคโอนเงิน → แจ้งคณะ → เจ้าหน้าที่รวบรวมข้อมูล → ทำบันทึกข้อความส่งกองคลัง → กองคลังออกใบเสร็จ ระบบนี้มาแทนขั้นตอน "แจ้งคณะ + รวบรวมข้อมูล" ให้กลายเป็นฟอร์มที่ผู้บริจาคกรอกเอง แล้วเจ้าหน้าที่กดพิมพ์ออกมาเป็นเอกสาร A4 แนบบันทึกข้อความได้ทันที

**คณะไม่ออกใบเสร็จ/ใบกำกับภาษีเอง** ระบบนี้จึงไม่ใช่ระบบการเงิน ไม่เชื่อมต่อ payment gateway ไม่ตัดบัตร ไม่มี API กับกองคลัง ผู้บริจาคโอนเงินเองผ่านบัญชีธนาคาร/QR ของคณะ แล้วแนบสลิปเข้ามาเป็นหลักฐาน

## 2. Goals

- ผู้บริจาคกรอกฟอร์มออนไลน์ แนบสลิป กดบันทึก แล้วได้ใบขอบคุณที่พิมพ์/บันทึก PDF ได้ทันทีบนหน้าจอ
- รองรับ 2 track: ต้องการลดหย่อนภาษี และไม่ต้องการลดหย่อนภาษี โดยเก็บข้อมูลภาษีเฉพาะ track ที่ขอ
- เจ้าหน้าที่พิมพ์ **แบบฟอร์มการรับบริจาค A4 หน้าเดียว พร้อมรูปสลิปในหน้าเดียวกัน** เพื่อแนบบันทึกข้อความ
- เจ้าหน้าที่แก้ข้อมูลที่ผู้บริจาคกรอกผิดได้ โดยทุกการแก้ถูกบันทึก audit
- เลขผู้เสียภาษี 13 หลักและที่อยู่รับเอกสาร เข้าถึงได้เฉพาะผู้มีสิทธิ์ และ **ทุกการเปิดอ่านถูกบันทึก audit แบบที่ bypass ไม่ได้**
- หน้าผู้บริจาคไม่ดึงข้อมูลนิสิตเลย

## 3. Non-goals

- ไม่ออกใบเสร็จรับเงิน/ใบกำกับภาษี (กองคลังทำ)
- ไม่เชื่อม payment gateway / ไม่ตัดบัตรเครดิต / ไม่ตรวจยอดกับธนาคารอัตโนมัติ — เจ้าหน้าที่ยืนยันด้วยตาจากสลิป
- **ไม่ส่งอีเมลใด ๆ** (ตัดสินใจไว้ในข้อ 6.2)
- ไม่มีระบบล็อกอินสำหรับผู้บริจาค
- **ไม่มีหน้าค้นหาย้อนหลังสำหรับผู้บริจาค** (ตัดสินใจไว้ในข้อ 10.8)
- ไม่แสดงรายชื่อ/ยอดรายคน/ข้อความอวยพรบนหน้าสาธารณะ (ตัดสินใจไว้ในข้อ 7.10)
- ไม่แก้บั๊กระบบรับสมัครทุนเดิม (Phase 0 เป็นงานของ Codex — ดูข้อ 9)

## 4. Anti-goals

สิ่งที่ถ้าเกิดขึ้น ถือว่างานนี้ล้มเหลว แม้โค้ดจะทำงานได้

- **เลขผู้เสียภาษี 13 หลักรั่ว** — ข้อมูลส่วนบุคคลตาม PDPA ถ้าหลุดสาธารณะ หรือ `scholarship_admin` อ่านได้ หรืออ่านได้โดยไม่เหลือร่องรอย ถือว่าล้ม
- **ยอดกองทุนไม่ตรง** — ถ้ากดเปลี่ยนสถานะซ้ำแล้วยอดบวกเบิ้ล หรือ reject แล้วไม่หักคืน หรือแก้ยอดแล้วกองทุนไม่ปรับตาม ตัวเลขที่เอาไปทำบันทึกข้อความจะผิด
- **ตัวเลขบนแบบฟอร์มที่พิมพ์ออกไปผิด** — เอกสารนี้ไปถึงกองคลัง
- **กลายเป็นช่องทาง abuse ที่ทำให้ค่า Firebase วิ่ง** — Blaze ไม่มี hard spending cap
- **เจ้าหน้าที่ต้องพิมพ์หลายหน้าหรือจัดหน้าเอง** — ถ้าฟอร์มไม่พอดี A4 หน้าเดียว หรือสลิปไปอยู่หน้า 2 ระบบก็ไม่ได้ลดงานจริง
- **ผู้บริจาคกดบันทึกแล้วไม่ได้อะไรกลับไป** — ไม่มีอีเมลและไม่มีหน้าค้นหาย้อนหลัง หน้าจอต้องทำหน้าที่นี้ให้ครบ

## 5. ข้อจำกัดและ prerequisite

### 5.1 ข้อจำกัดทางเทคนิค

- repo เดียว, Firebase project `alpine-insight-1t3g1` เดียว, named Firestore DB `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0`
- Cloud Functions ทุกตัวต้องส่ง `databaseId` และ `region: 'asia-southeast1'` เพราะใช้ named DB ไม่ใช่ `(default)`
- Frontend host บน GitHub Pages → ไม่มี SSR, `vite.config.ts` มี `base: './'` อยู่แล้ว
- UI ภาษาไทย / โค้ดและคอมเมนต์ภาษาอังกฤษ / tests เป็น `.cjs` ใน `tests/`
- Tailwind v4 ใช้สี `oklch()` ซึ่ง `html2canvas` ไม่รองรับ → งานพิมพ์ต้องใช้ hex
- repo ยังไม่มี infra สำหรับ rules emulator test เลย (ไม่มี `firebase-tools`, ไม่มี `@firebase/rules-unit-testing`, ไม่มี `test` script, ไม่มี emulator config) และ CI ไม่ได้ build `functions/` — ต้องสร้างขึ้นใหม่ในงานนี้
- ห้าม commit secret ลง repo

### 5.2 Prerequisite ที่ต้องทำที่ Console / gcloud (ไม่ใช่งานโค้ด)

| # | สิ่งที่ต้องทำ | ถ้าไม่ได้ทำ |
|---|---|---|
| P1 | **ยืนยันว่าโปรเจกต์อยู่บน Blaze** — หลักฐานบ่งชี้ว่าใช่แล้ว (Cloud Functions v2 + named DB + reCAPTCHA Enterprise key ซึ่ง Spark ทำไม่ได้) | สร้าง Storage bucket ไม่ได้ |
| P2 | **เปิด App Check enforcement** ทั้ง Firestore และ Functions (`CLAUDE.md` ระบุว่ายังค้าง) | มาตรการกัน abuse ทั้งชุดไม่มีอะไรรองรับ และค่าใช้จ่ายวิ่งได้ |
| P3 | **ให้สิทธิ์ `roles/iam.serviceAccountTokenCreator`** แก่ service account ของ Functions | v4 signed URL ใช้ไม่ได้ → ต้องใช้ fallback ในข้อ 7.4 |
| P4 | **ตั้ง CORS ที่ Storage bucket** ให้โดเมน GitHub Pages | หน้าพิมพ์โหลดสลิปด้วย `getBlob()` ไม่ได้ |
| P5 | **C1 + โมเดล claims ของ Codex merge ขึ้น main** | ระบบขึ้นใช้งานจริงไม่ได้ (ดูข้อ 9.1) |

P3 เป็นข้อเดียวที่เปลี่ยนรูปโค้ด จึงออกแบบ fallback รองรับไว้ ส่วน P1/P2/P4/P5 เป็นงาน deploy ไม่กระทบโครงสร้าง

#### สถานะจริงเมื่อจบ Phase 2A (9 ธ.ค. 2569)

| ข้อ | สถานะ | หมายเหตุ |
|---|---|---|
| P1 Blaze | **ยังไม่ยืนยันกับเจ้าของโปรเจกต์** | หลักฐานทางอ้อมยังบ่งชี้ว่าใช่ โค้ดไม่ขึ้นกับข้อนี้ |
| P2 App Check enforcement | **ยังไม่เปิด** | โค้ดฝั่ง callable ตั้ง `enforceAppCheck: true` ครบ 9/9 แล้ว รอเปิดที่ Console ซึ่งเป็นสิทธิ์ของเจ้าของโปรเจกต์ |
| P3 `serviceAccountTokenCreator` | **ยังไม่ให้สิทธิ์** | จึงต้องใช้ fallback ตามข้อ 7.4 ดูด้านล่าง |
| P4 CORS ที่ bucket | **ยังไม่ตั้ง** | หน้าพิมพ์แบบฟอร์มจะเว้นช่องสลิปพร้อมข้อความอธิบาย ไม่ล้มทั้งหน้า |
| P5 C1 merge ขึ้น main | **เสร็จแล้ว** | PR #11 merge commit `e8437fb` · rules helper ของ Codex ถูกใช้แทนของเดิมทั้งหมด |

P2 เป็นข้อที่เร่งที่สุด เพราะเป็นทั้งมาตรการกัน abuse และตัวคุมค่าใช้จ่ายบน Blaze

---

## 6. ทางเลือกที่พิจารณา (Approaches)

### 6.1 สถาปัตยกรรมภาพรวม — ตัดสินแล้วก่อนเข้างานนี้

ทีมรีวิว swarm 3 คน + verifier สรุปเอกฉันท์มาแล้วใน handoff ไม่เปิดประเด็นใหม่ บันทึกไว้เพื่อให้ผู้อ่านเข้าใจที่มา

| ทาง | สาระ | ทำไมไม่เลือก / เลือก |
|---|---|---|
| Monolith | เพิ่มแท็บที่ 7 ใน `App.tsx` | **ไม่เลือก** — UX สับสน, dock ล้น, role เดียวเห็น PII ภาษีผู้บริจาค, bundle โตขึ้นสำหรับทุกคน |
| แยก 2 repo / 2 project | คนละ codebase คนละ Firebase project | **ไม่เลือก** — ไม่มีการต่อ API กับการเงินอยู่แล้ว จึงเป็นแค่ภาระเพิ่ม + ยอดกองทุนสองที่ไม่ตรงกัน + transaction ข้าม DB ไม่ได้ ทั้งที่ต้องตัดยอด `fund → allocation → awardedAmount` แบบ atomic |
| **Hybrid (เลือก)** | repo เดียว project เดียว DB เดียว แต่แยก frontend เป็น Vite MPA และ backend เป็น bounded collections + callable-only write | OG meta แยกสำหรับแชร์ LINE/Facebook, bundle หน้าผู้บริจาคเบา, ไม่ดึง listener `public_applications`, ยัง transaction ข้าม collection ได้ |

### 6.2 การแจ้งผู้บริจาคหลังกดบันทึก — ตัดสินในการสนทนานี้

handoff เดิมกำหนดว่า "กดบันทึกแล้วส่งอีเมลขอบคุณทันที" ผู้ใช้กลับคำตัดสินนี้

| ทาง | สาระ | ข้อแลกเปลี่ยน |
|---|---|---|
| **ใบขอบคุณบนหน้าจอ (เลือก)** | กดบันทึกแล้วขึ้นหน้าแสดงรหัสอ้างอิง ยอด วันเวลา ชื่อกองทุน พร้อมปุ่มพิมพ์/บันทึก PDF | ไม่ต้องมี infra เพิ่มเลย ผู้บริจาคได้หลักฐานทันที · **ข้อเสีย:** ไม่มีอะไรเข้ากล่องจดหมาย ถ้าปิดแท็บแล้วหายเลย |
| ปุ่ม `mailto:` ให้เจ้าหน้าที่ส่งเอง | เปิด mail client ของเจ้าหน้าที่พร้อมเนื้อหาเติมไว้ | ศูนย์ค่าใช้จ่าย ดูเป็นทางการ · **ผู้ใช้ไม่เอา** |
| อีเมลอัตโนมัติ | Nodemailer/Resend ผ่าน Cloud Function | ตรง handoff เดิม · **ไม่เลือก** — ต้องแบกงานกันสแปมทั้งชุด และเป็นช่องโจมตี open email relay ที่ใหญ่ที่สุดของระบบ |

**ผลจากการเลือก — ตัดออกทั้งหมด:** `sendImmediateDonationThankYouEmail`, `resendDonationThankYouEmail`, Nodemailer/Resend, `defineSecret` สำหรับ SMTP, `sanitizeForEmailText()`, rate limit ต่ออีเมลปลายทาง 2/ชม. & 5/วัน, global 120/ชม., transaction lock `pending→sending`, เทมเพลตอีเมล 2 track, ฟิลด์ `thankYouEmailStatus`

เพราะหน้าจอกลายเป็นช่องทางเดียวที่ผู้บริจาคได้หลักฐาน ใบขอบคุณจึงต้องเด่นและกดพิมพ์ได้ชัด ไม่ใช่ toast เล็ก ๆ และต้องมีข้อความเตือนให้บันทึกไว้ก่อนปิดหน้า

### 6.3 ที่เก็บสลิป

| ทาง | ข้อแลกเปลี่ยน |
|---|---|
| base64 ใน Firestore doc (แบบที่ระบบเดิมทำกับไฟล์แนบใบสมัคร) | **ไม่เลือก** — doc Firestore จำกัด 1MiB ระบบเดิมติดเพดาน ~850KB/ใบอยู่แล้ว และทำให้ทุก query ลากไฟล์มาด้วย |
| **Firebase Storage (เลือก)** | ต้องเพิ่ม `storage.rules` + ตั้ง CORS · ได้ signed URL, จำกัดสิทธิ์อ่านได้จริง, ไม่กินโควตา Firestore |

### 6.4 การรับประกัน audit ของข้อมูลภาษี

| ทาง | ข้อแลกเปลี่ยน |
|---|---|
| client อ่าน Firestore ตรง แล้วเรียก `logTaxDetailAccess` แยก (ร่างแรกของ doc นี้) | **ไม่เลือก** — `donation_admin` อ่านด้วย SDK แล้วไม่เรียก logger ก็ได้ audit กลายเป็นแค่คำแนะนำ ขัด Goal ที่เขียนไว้เอง |
| **`read: if false` + callable `getDonationTaxDetails` ที่อ่านและลง audit ใน transaction เดียว (เลือก)** | bypass ไม่ได้จริง · **ข้อแลกเปลี่ยน:** หน้าแอดมินต้องรับข้อมูลภาษีจาก callable ไม่ใช่จาก listener จึงไม่ real-time ส่วนนั้น |

---

## 7. การออกแบบที่ตัดสินแล้ว

### 7.1 Roles (custom claims)

| claim | อ่าน/ทำอะไรได้ |
|---|---|
| `admin` | ทุกอย่าง (super) + ตั้งค่ากองทุน + ให้สิทธิ์ผู้อื่น |
| `donation_admin` | อ่าน `donations`, เรียก `getDonationTaxDetails`, อ่านสลิป, พิมพ์แบบฟอร์ม, แก้ข้อมูล, เปลี่ยน `workflowStatus` |
| `scholarship_admin` | คัดกรอง/จัดสรรทุน — **อ่านข้อมูลภาษีและสลิปไม่ได้** |

claim เป็นหลาย key บน token เดียวกัน (`{admin, donation_admin, scholarship_admin}`) จึงต้อง **merge** ไม่ใช่ `setCustomUserClaims` ทับ — ทับซ้อนกับ C1 ของ Codex (ดูข้อ 9.1)

### 7.2 Collections

ทุก collection ของบริจาคตั้ง `allow write: if false` ใน `firestore.rules` เขียนผ่าน callable เท่านั้น

**`scholarship_funds/{fundId}`** — read: `admin`/`donation_admin`/`scholarship_admin`, write: `if false`
`title, fundType('general_pool'|'named_fund'), restrictedDepartment?, targetAmount, initialCarryOverAmount, totalConfirmedAmount, allocatedAmount, confirmedDonorCount, receivingAccountDisplay{bankName, accountName, accountNumber, qrAssetPath?}, printHeaderOrgName, status('active'|'closed'), createdAt, updatedAt`

**`donations/{donationId}`** — read: `admin`/`donation_admin`, write: `if false`
`referenceCode, submissionToken(UUID idempotency), fundId, academicYear, taxTrack('tax_deduction'|'no_tax_deduction'), donorDisplayName, isAnonymousPublic, donorEmail?, donorPhone?, alumniNote?, wishMessage?, amount, amountThaiText(server คำนวณ), transferDate, transferTime, slipStoragePath, slipMimeType, slipFileSize, slipSha256, workflowStatus, isCountedInFundPool, internalMemoRef?, memoForwardedAt?, staffNotes?, reviewedByEmail?, amendmentCount, pdpaConsent, createdAt, updatedAt`

`isAnonymousPublic` ยังเก็บไว้แม้ 2A ไม่มีหน้าสาธารณะรายคน เพราะเป็นเจตนาที่ผู้บริจาคแสดงไว้ และ 2C อาจทำ donor wall

**`donation_tax_details/{donationId}`** — **เฉพาะ track 1** · **read: `if false`** · write: `if false`
`entityType, taxReceiptName, taxId(13 หลัก + checksum), receiptDeliveryAddress, phone, deliveryPreference`
- track 2 ส่ง `taxId`/ที่อยู่มา → **reject** ไม่ใช่เมินเฉย
- ห้าม cache ลง `localStorage`/`IndexedDB` เด็ดขาด
- อ่านได้ทางเดียวคือ callable `getDonationTaxDetails` ซึ่งลง audit ใน transaction เดียวกัน

**`used_slip_hashes/{sha256}`** — Functions only, กันสลิปซ้ำ · เก็บ `donationId, createdAt`
**`donation_amendments/{amendmentId}`** — Functions only, read: `admin`/`donation_admin` · ประวัติการแก้ (ดูข้อ 7.6)
**`fund_allocations/{allocationId}`** — วาง schema ไว้ใน 2A แต่ยังไม่มี UI (รอ 2B)
**`public_fund_summaries/{fundId}`** — public read · **ไม่มี PII และไม่มีรายการรายคน** (ดูข้อ 7.10)

`public_recent_donations` **ถูกตัดออก** ตามการตัดสินในข้อ 7.10

### 7.3 Audit log

ระบบเดิมมี `writeAuditLog` ที่ `functions/src/index.ts:30-35` ซึ่ง **ใช้ `Date.now()` และ `.catch(() => {})` กลืน error** ใช้ตัวนั้นกับงานบริจาคไม่ได้ จะเขียน helper ใหม่ใน `donations.ts`:

- ใช้ `FieldValue.serverTimestamp()`
- **ห้าม** `.catch(() => {})` — audit เขียนไม่ได้ ต้องให้ธุรกรรมล้ม
- เขียนใน transaction เดียวกับธุรกรรมที่มันบันทึก

เหตุการณ์ที่ต้องลง audit: `submit_donation`, `read_tax_details`, `print_intake_form`, `amend_donation`, `change_workflow_status`, `upsert_fund`

### 7.4 สลิป (Firebase Storage)

**ทางหลัก — signed URL** (ต้องมี P3)
```
1. client ย่อรูป ≤1600px  →  jpeg/png ≤3MB
2. createSlipUploadUrl()  →  v4 signed URL อายุ 10 นาที  →  staging_slips/{token}.{ext}
3. submitDonation()       →  ตรวจ magic bytes + SHA-256
                          →  เช็ก used_slip_hashes/{sha256} ซ้ำ → reject
                          →  ย้ายไป donation_slips/{year}/{donationId}.{ext}
```

**ทาง fallback — ถ้า P3 ให้สิทธิ์ signBlob ไม่ได้**
ส่ง bytes ผ่าน callable ตรง (3MB base64 ≈ 4MB payload ยังอยู่ใต้เพดาน callable 10MB) แล้วให้ function เขียนลง Storage ด้วย admin SDK ตัด `createSlipUploadUrl` ออก และ `submitDonation` รับไฟล์มาพร้อมฟอร์มในครั้งเดียว — ง่ายกว่าแต่เสีย streaming และกิน memory ของ function

ตัดสินเลือกทางใดตอนเริ่ม implement หลังยืนยัน P3 แล้ว client-side resize เหมือนกันทั้งสองทาง

**ผลการตัดสินใจ: ทำไว้ทั้งสองทาง ไม่ต้องเลือก**

`createSlipUploadUrl` พยายามสร้าง v4 signed URL ก่อน ถ้า service account ยังไม่มีสิทธิ์ signBlob
จะคืน `uploadUrl: null` แล้ว client ส่งไฟล์เป็น `bytesBase64` ผ่าน callable แทน
เลือกแบบนี้เพราะ P3 ยังไม่ได้ให้สิทธิ์ และการบังคับเลือกทางเดียวแปลว่าระบบขึ้นใช้งานไม่ได้จนกว่า
เจ้าของโปรเจกต์จะไปกดที่ Console ส่วนการแยกเป็นสองทางทำให้ระบบใช้งานได้ทันทีด้วยทาง fallback
แล้วเปลี่ยนไปใช้ signed URL เองโดยไม่ต้องแก้โค้ดเมื่อ P3 เสร็จ

ขนาดไฟล์ถูกจำกัดที่ 3 MB และ client บีบเป็น JPEG ก่อนเสมอ ทาง fallback จึงไม่เสี่ยงชน payload limit
ของ callable (10 MB) แม้ผู้บริจาคจะอัปโหลดภาพจากมือถือความละเอียดสูง

**`storage.rules` — 3 โซน**

| path | read | write |
|---|---|---|
| `public_fund_assets/**` (QR กองทุน) | `true` | `false` |
| `staging_slips/**` | `false` | `false` (เข้าได้ทาง signed URL เท่านั้น) |
| `donation_slips/**` | `admin` / `donation_admin` | `false` |

QR ต้องอยู่โซน public เพราะหน้า `/donate/` เป็นหน้าสาธารณะที่ผู้บริจาคยังไม่ล็อกอิน จึงแยก prefix ออกจากสลิปเด็ดขาด ไม่ใช่ผ่อนกฎของ `donation_slips/`

ตรวจ **magic bytes** ไม่เชื่อ `Content-Type` ที่ client ส่งมา

### 7.5 Cloud Functions — `functions/src/donations.ts`

ไฟล์ใหม่แยกทั้งหมด ทุกตัวส่ง `databaseId` + `region` + `enforceAppCheck: true` + `maxInstances`

| ฟังก์ชัน | สิทธิ์ | สาระ |
|---|---|---|
| `createSlipUploadUrl` | public | App Check, rate limit, คืน signed URL 10 นาที (ตัดออกถ้าใช้ fallback 7.4) |
| `submitDonation` | public | validate 2 track, checksum 13 หลัก, magic bytes + hash, transaction เขียน `donations` (+ `donation_tax_details`) + audit, idempotent ด้วย `submissionToken` |
| `getDonationTaxDetails` | `donation_admin` | อ่านข้อมูลภาษี + ลง audit ใน transaction เดียว — **ทางเดียวที่อ่านได้** |
| `amendDonation` | `donation_admin` | แก้ข้อมูลที่กรอกผิด + ปรับยอดกองทุนตาม delta + เขียน `donation_amendments` + audit ทั้งหมดใน transaction เดียว (ดูข้อ 7.6) |
| `updateDonationWorkflowStatus` | `donation_admin` | transaction + `isCountedInFundPool` กันบวกยอดซ้ำ, **ไม่มี hard delete — void เท่านั้น** (ดูข้อ 7.7) |
| `upsertScholarshipFund` | `admin` | สร้าง/แก้กองทุน ชื่อหน่วยงานบนหัวฟอร์ม เลขบัญชี |
| `createFundQrUploadUrl` | `admin` | อัปโหลด QR ไป `public_fund_assets/` |
| `syncPublicFundSummary` | trigger | sync `public_fund_summaries` |

`allocateScholarshipFromFund` **เลื่อนไป 2B** เพราะต้องแก้ `ReviewerDashboard.tsx` ซึ่งเป็นพื้นที่ของ Codex ใน Phase 0

### 7.6 การแก้ข้อมูลที่กรอกผิด — `amendDonation`

เจ้าหน้าที่ตรวจสลิปด้วยตา ถ้ายอดหรือชื่อไม่ตรงกับที่ผู้บริจาคกรอก ต้องแก้ได้ เพราะตัวเลขนี้ไปอยู่บนบันทึกข้อความส่งกองคลัง

**แก้ได้:** `amount`, `transferDate`, `transferTime`, `donorDisplayName`, `donorEmail`, `donorPhone`, `staffNotes` และของ track 1: `entityType`, `taxReceiptName`, `receiptDeliveryAddress`, `phone`, `deliveryPreference`

**แก้ไม่ได้ — ต้อง reject แล้วให้กรอกใหม่:** `taxTrack`, `taxId`, `fundId`, ฟิลด์สลิปทั้งหมด, `referenceCode`, `submissionToken`

เหตุผลที่กั้น `taxTrack` และ `taxId`: การเปลี่ยน track ย้ายข้อมูลข้าม collection และเปลี่ยนฐานความยินยอมที่ผู้บริจาคให้ไว้ ส่วน `taxId` ที่ผิดเป็นเรื่องที่ต้องให้เจ้าตัวยืนยัน ไม่ใช่เจ้าหน้าที่เดา

**ทุกครั้งที่แก้** เขียน `donation_amendments` หนึ่ง doc เก็บ `donationId, fieldPath, oldValue, newValue, reason(จำเป็น), amendedByEmail, amendedAt` + audit entry + เพิ่ม `amendmentCount` ทั้งหมดใน transaction เดียว

**ถ้าแก้ `amount` ขณะ `isCountedInFundPool === true`** ปรับ `scholarship_funds.totalConfirmedAmount` ด้วย delta ใน transaction เดียวกัน ไม่ใช่คำนวณใหม่ทั้งก้อน

**ปุ่ม override สลิปซ้ำ** — ถ้าผู้บริจาคต้องกรอกใหม่หลัง reject สลิปเดิมจะติด `used_slip_hashes` เจ้าหน้าที่จึงต้องมีปุ่มปล่อย hash นั้น (`releaseSlipHash` รวมไว้ใน `amendDonation` family) พร้อม `reason` และ audit

### 7.7 ยอดกองทุน — transition table

**สถานะที่บวกเงินเข้ากองทุนคือ `verified_in_faculty`** ไม่ใช่ `submitted` และไม่ใช่ `memo_forwarded` เพราะ `submitted` ยังไม่มีใครตรวจสลิป และ `memo_forwarded` เกิดหลัง verified จึงนับซ้ำไม่ได้

| จาก → ไป | ผลต่อ `totalConfirmedAmount` / `confirmedDonorCount` | `isCountedInFundPool` |
|---|---|---|
| `submitted` → `verified_in_faculty` | **+amount / +1** | `true` |
| `submitted` → `rejected` | ไม่เปลี่ยน | คง `false` |
| `verified_in_faculty` → `memo_forwarded` | ไม่เปลี่ยน | คง `true` |
| `verified_in_faculty` → `submitted` | **−amount / −1** | `false` |
| `verified_in_faculty` → `rejected` | **−amount / −1** | `false` |
| `memo_forwarded` → `rejected` | **−amount / −1** | `false` |
| ไป → สถานะเดิม (กดซ้ำ) | ไม่เปลี่ยน | คงเดิม |

การบวก/หักอ่านจาก `isCountedInFundPool` เป็นตัวตัดสิน ไม่อ่านจากสถานะ เพื่อให้กดซ้ำกี่ครั้งก็ไม่เบิ้ล

**`totalConfirmedAmount` ไม่รวม `initialCarryOverAmount`** — เป็นสองฟิลด์แยกกัน ยอดที่แสดงต่อสาธารณะและบนฟอร์มคือ `initialCarryOverAmount + totalConfirmedAmount` คำนวณตอนแสดง เพื่อให้แยกได้ว่าเงินก้อนไหนมาจากการบริจาครอบนี้

### 7.8 กันค่าใช้จ่ายวิ่ง (cost control)

Blaze ไม่มี hard spending cap budget alert แจ้งเตือนแต่ไม่หยุดมิเตอร์ จึงถือเป็น **cost control** ไม่ใช่แค่กันสแปม

- `enforceAppCheck: true` ทุก callable (ต้องทำ P2 ด้วย)
- `maxInstances` ทุกตัว
- rate limit ต่อ IP **30/ชม.** — ไม่ใช่ 5 เพราะ wifi มหาวิทยาลัยอยู่หลัง NAT ตัวเดียว คนในงานจะถูกบล็อกหมด
- สลิปต้องเป็นรูปจริง (magic bytes) และ hash ไม่ซ้ำ → ยิงเปล่า ๆ สร้าง record ไม่ได้

### 7.9 Frontend — Vite MPA

```
index.html         →  ระบบทุนนิสิต (เดิม ไม่แตะเนื้อหา)
donate/index.html  →  หน้าผู้บริจาค + หน้าแอดมินบริจาค (ใหม่)
```
ผ่าน `build.rollupOptions.input` — `base: './'` มีอยู่แล้วจึงทำงานบน GitHub Pages ได้

- หน้า `/donate/` **ไม่ subscribe `public_applications`** อ่านแค่ `public_fund_summaries`
- OG meta แยก สำหรับแชร์ LINE/Facebook
- หน้าแอดมินบริจาคอยู่ใน entry `donate/` เดียวกัน แยกด้วย route ภายใน โหลดผ่าน `React.lazy` — **ไม่แตะ `src/App.tsx` และไม่ยัดเข้า `ReviewerDashboard.tsx` ที่ยาว 2,448 บรรทัดอยู่แล้ว**
- คอมโพเนนต์ใหม่ทั้งหมดอยู่ใต้ `src/donation/**`

หน้าจัดการกองทุน (ตั้งชื่อกองทุน เลขบัญชี QR ชื่อหน่วยงานบนหัวฟอร์ม เป้าหมาย ยอดยกมา) อยู่ในขอบเขต 2A เพราะถ้าไม่มี ต้องไปแก้ Firestore ด้วยมือที่ Console ก่อน `/donate/` จะใช้งานได้

### 7.10 หน้าสาธารณะ — แสดงยอดรวมเท่านั้น

`public_fund_summaries/{fundId}` มีแค่: `title, fundType, restrictedDepartment?, targetAmount, totalRaisedAmount(= carryOver + confirmed), confirmedDonorCount, status, updatedAt, receivingAccountDisplay?`

`receivingAccountDisplay` มีได้แค่ `bankName, accountName, accountNumber, qrAssetPath?` เป็น allowlist ซ้อน allowlist
เพิ่มเข้ามาหลังรีวิวทั้ง branch เพราะข้อ 7.11 วางบัญชี/QR ไว้ในฟอร์มของผู้บริจาคที่ยัง**ไม่ได้ล็อกอิน**
ถ้าไม่เผยแพร่ ผู้บริจาคจะถูกขอให้แนบสลิปของการโอนที่เขาไม่มีทางโอนได้
ข้อมูลบัญชีเป็นของคณะเองและประกาศอยู่แล้วบนโปสเตอร์ ต่างจากข้อมูลผู้บริจาคซึ่งเป็นของคนอื่น
(`storage.rules` เปิด `public_fund_assets` ให้อ่านสาธารณะด้วยเหตุผลเดียวกันตั้งแต่แรก)

**ไม่แสดง** รายชื่อผู้บริจาค ยอดรายคน และ `wishMessage`

เหตุผล: ยอดรายคนเปิดเผยว่าใครให้มาก-น้อย ซึ่งละเอียดอ่อนกว่าที่คนบริจาคคาด และ `wishMessage` เป็นข้อความที่ผู้บริจาคพิมพ์อิสระ ถ้าขึ้นหน้าเว็บมหาวิทยาลัยโดยไม่มีคนรีวิว คือช่องให้ข้อความไม่เหมาะสมขึ้นเว็บทางการ การตรวจสลิปไม่ใช่การรีวิวข้อความ `wishMessage` จึงเก็บไว้ให้เจ้าหน้าที่อ่านอย่างเดียว

ผลพลอยได้: ไม่ต้องมีขั้นอนุมัติข้อความ ไม่ต้องมี `public_recent_donations`

### 7.11 ฟอร์ม 2 track

```
┌─ ท่านต้องการใบเสร็จเพื่อลดหย่อนภาษีหรือไม่ ─────────┐
│  ( ) ต้องการ        ( ) ไม่ต้องการ                  │
└─────────────────────────────────────────────────────┘
      │                      │
      │ track 1              │ track 2
      ▼                      ▼
 ประเภทผู้บริจาค         ชื่อที่ใช้แสดง
 ชื่อสำหรับออกใบเสร็จ    ( ) ไม่ประสงค์ออกนาม
 เลขผู้เสียภาษี 13 หลัก
 ที่อยู่รับเอกสาร
 โทรศัพท์ (จำเป็น)
 ช่องทางรับเอกสาร
      │                      │
      └──────────┬───────────┘
                 ▼
      กองทุน · ยอดเงิน · วันเวลาโอน
      [ บัญชี/QR ของกองทุนแสดงที่นี่ ]
      แนบสลิป · ข้อความอวยพร (ไม่บังคับ)
      ยินยอม PDPA
                 ▼
         [ บันทึกการบริจาค ]
                 ▼
   ใบขอบคุณบนหน้าจอ + [พิมพ์] [บันทึก PDF]
   ⚠ โปรดบันทึกหรือพิมพ์ไว้ ระบบไม่ส่งอีเมล
     และไม่มีหน้าค้นหาย้อนหลัง
```

### 7.12 แบบฟอร์มการรับบริจาค A4 — `DonationIntakePrintModal.tsx`

A4 portrait หน้าเดียว ประกอบด้วย

```
┌──────────────────────────────────────────────┐
│  แบบฟอร์มการรับบริจาคเงินเพื่อทุนการศึกษา     │
│  <printHeaderOrgName>                        │
│  รหัสอ้างอิง: DN-2569-0001-A7KQ               │
│  วันที่รับ: ____  เลขที่บันทึกข้อความ: ______   │
│  [x] ขอลดหย่อนภาษี   [ ] ไม่ขอลดหย่อนภาษี     │
├──────────────────────────────────────────────┤
│  ประเภท       │ บุคคลธรรมดา                   │
│  ชื่อออกใบเสร็จ│ ...                          │
│  เลข 13 หลัก  │ □□□□□□□□□□□□□  (จัดช่อง)      │
│  ที่อยู่       │ ...                          │
│  ช่องทางรับ   │ ...                          │
│  ยอดเงิน      │ 5,000.00 บาท                 │
│  ตัวอักษร     │ ห้าพันบาทถ้วน                 │
├──────────────────────────────────────────────┤
│         [ รูปสลิปการโอนเงิน ]                 │
│         max-height: 125mm                    │
│         object-fit: contain                  │
├──────────────────────────────────────────────┤
│  ผู้ตรวจ ______________  วันที่ __________     │
└──────────────────────────────────────────────┘
```

track 2 แทนบล็อกข้อมูลภาษีด้วยข้อความ `'ไม่ประสงค์ขอลดหย่อนภาษี'`

ข้อมูลภาษีในฟอร์มนี้มาจาก `getDonationTaxDetails` การกดพิมพ์จึงลง audit อัตโนมัติอยู่แล้ว

สิ่งที่ต้องทำให้ถูก (ระบบเดิมพลาดทุกข้อ — ยืนยันที่ `ApplicationSlipModal.tsx:266`)
- `escapeHtml()` ทุกค่าที่ยัดเข้า HTML **รวม `<title>`** — ของเดิมใส่ชื่อดิบเป็นช่อง XSS
- รอ `document.fonts.ready` **และ** `img.decode()` ก่อน `print()` — ไม่ใช้ `setTimeout` คงที่
- ใช้สี **hex** ไม่ใช้ `oklch()`
- ชื่อไฟล์ `แบบฟอร์มรับบริจาค_<ref>_<name>.pdf` — ไม่ชนกับใบสมัคร/ใบคะแนน
- `URL.revokeObjectURL()` หลังใช้งาน

---

## 8. Acceptance criteria

**Build & test** — ผ่านทั้งหมด
- `npm run lint`
- `npm run build` (ต้องได้ทั้ง `dist/index.html` และ `dist/donate/index.html`)
- `npm --prefix functions run build`
- `node --test tests/*.cjs` (baseline เดิม 60/60 + test ใหม่)
- rules emulator test (สร้าง infra ใหม่ — ระบบเดิมทดสอบ rules ด้วย regex + `node:vm` ซึ่งไม่ใช่การทดสอบจริง)
- CI build `functions/` ด้วย (ตอนนี้ไม่ build)

**พฤติกรรม**
- track 2 ส่ง `taxId`/ที่อยู่มา → reject
- track 1 checksum 13 หลักผิด → reject
- สลิป hash เดิมซ้ำ → reject; เจ้าหน้าที่ปล่อย hash แล้วส่งใหม่ได้
- retry ด้วย `submissionToken` เดิม → ไม่สร้าง record ซ้ำ
- `scholarship_admin` อ่าน `donation_tax_details` และสลิปไม่ได้ (emulator)
- **`donation_admin` อ่าน `donation_tax_details` ตรงด้วย SDK ไม่ได้** — ต้องผ่าน callable (emulator)
- เรียก `getDonationTaxDetails` หรือพิมพ์ฟอร์ม → มี audit record ทุกครั้ง
- `submitted → verified_in_faculty` บวกยอด; กดซ้ำไม่บวกเบิ้ล; `verified → rejected` หักคืน; `verified → memo_forwarded` ไม่เปลี่ยนยอด
- `amendDonation` แก้ `amount` ขณะนับยอดแล้ว → กองทุนปรับตาม delta และมี `donation_amendments` record
- `amendDonation` พยายามแก้ `taxTrack`/`taxId`/`fundId` → reject
- หน้า `/donate/` ไม่ subscribe `public_applications`
- `public_fund_summaries` ไม่มีชื่อผู้บริจาค ยอดรายคน หรือ `wishMessage`
- แบบฟอร์มพิมพ์ออก A4 หน้าเดียวพร้อมสลิป ทั้งปุ่มพิมพ์และดาวน์โหลด PDF

---

## 9. การแบ่งงานกับ Codex

Codex ทำ Phase 0 (แก้ระบบเดิม) ขนานกันใน repo เดียวกัน

### 9.1 Hard gate — ต้องเสร็จก่อนงานบริจาคขึ้นใช้จริง

**C1 (ยึดสิทธิ์ admin) และโมเดล custom claims** เป็นงานชิ้นแรกสุดของ Codex

เหตุผล: ตอนนี้ใครที่ email verified ก็ยึด admin ได้ (`functions/src/index.ts:175-197` ไม่มี transaction ไม่มี `enforceAppCheck`) และ `firestore.rules:29-31` เปิดให้ admin เขียน/ลบ `system_metadata` → ลบ marker แล้วยึดซ้ำได้ ระบบบริจาคเก็บเลขผู้เสียภาษี 13 หลักไว้หลังสิทธิ์ `donation_admin` ซึ่งนั่งบน claims ชุดเดียวกัน **ถ้า C1 ยังไม่แก้ ระบบบริจาคขึ้นใช้งานจริงไม่ได้ แม้โค้ดจะเสร็จ**

นี่เป็น **go-live gate ไม่ใช่ start gate** — งานบริจาคเริ่มขนานกันได้จาก main ปัจจุบัน

**สิ่งที่ต้องขอจาก Codex:** `setAdminClaim` ปัจจุบันเขียน `{admin: true}` ทับ claims เดิมเสมอ Codex ต้องส่งมอบฟังก์ชันให้สิทธิ์ที่ **merge claims หลาย key** ได้ (`admin`, `donation_admin`, `scholarship_admin`) ถ้า Codex ไม่ส่งมอบ งานบริจาคต้องเพิ่ม `setDonationRoleClaim` เอง ซึ่งแปลว่าต้องแตะ `index.ts` — **เป็น dependency ที่ต้องยืนยันกับ Codex ก่อนเริ่มเขียนส่วนสิทธิ์**

### 9.2 เจ้าของไฟล์

| ของผม (บริจาค) | ของ Codex (Phase 0) |
|---|---|
| `functions/src/donations.ts` | `functions/src/index.ts`, `validation.ts` |
| `donate/index.html` | `index.html` |
| `src/donation/**` (ใหม่ทั้งหมด) | `src/components/**` เดิม, `src/utils/**`, `src/data/scholarshipData.ts`, `src/App.tsx` |
| `storage.rules` | — |
| `tests/donation-*.cjs`, `tests/rules/**` | `tests/*.cjs` เดิม |

### 9.3 ไฟล์ที่ทับซ้อน — 7 จุด

`firestore.rules` · `functions/src/index.ts` · `vite.config.ts` · `firebase.json` · `package.json` · `.github/workflows/{validate,deploy}.yml` · `src/components/ReviewerDashboard.tsx`

**ข้อตกลง (ผู้ใช้เลือก): แก้ได้ แก้น้อยที่สุด แล้ว rebase**

ร่างแรกของ doc นี้เสนอว่าจะไม่แตะทั้ง 7 ไฟล์และส่งเป็น patch แทน ซึ่งใช้ไม่ได้จริง — MPA ต้องแก้ `vite.config.ts`, Storage ต้องแก้ `firebase.json`, กฎบริจาคต้องเข้า `firestore.rules`, และ rules emulator test ต้องเพิ่ม devDependency กับ workflow ถ้าไม่แตะเลย acceptance criteria 6 จาก 9 ข้อตรวจเองไม่ได้ และ `/donate/` จะ build ไม่ออก

**วิธีลด conflict**
- แก้แบบ **เพิ่มต่อท้าย** ไม่จัดเรียงใหม่ ไม่ลบของเดิม ไม่จัด format ทั้งไฟล์
- `firestore.rules`: กฎบริจาคเป็นบล็อกต่อเนื่องก้อนเดียวต่อท้าย `match` เดิม ไม่แทรกกลาง
- `package.json`: เพิ่ม devDependency และ script ใหม่เท่านั้น **ไม่ลบ dep ที่ไม่ใช้** (`@google/genai`, `docx`, `express` ฯลฯ) — นั่นเป็นงาน dead-code cleanup ของ Codex
- `functions/src/index.ts`: แตะเฉพาะบรรทัด `export` ของ `donations.ts` ที่ท้ายไฟล์ ถ้าจำเป็น
- `ReviewerDashboard.tsx`: ไม่แตะเลยใน 2A (การเชื่อม fund pool อยู่ 2B)
- rebase ทับ Phase 0 ทุกครั้งที่ Codex merge แล้วรัน test ชุดเต็มซ้ำ

---

## 10. การตัดสินใจที่ผมทำเอง (ผู้ใช้ตรวจได้)

1. **`donorEmail` เปลี่ยนจากบังคับเป็นไม่บังคับทั้ง 2 track** — handoff บังคับไว้เพราะต้องส่งอีเมลขอบคุณ เหตุผลนั้นหายไปแล้ว เก็บไว้เป็นช่องทางให้เจ้าหน้าที่ติดต่อ และเป็นการลดข้อมูลตามหลัก PDPA data minimization
2. **`donorPhone` ยังบังคับสำหรับ track 1** — ต้องประสานการส่งใบเสร็จจริง
3. **ตัดฟิลด์ `thankYouEmailStatus` ออกทั้งหมด** — ไม่มีอีเมลแล้ว ไม่เก็บฟิลด์ที่ไม่มีใครเขียน
4. **`donation_tax_details` เป็น `read: if false` + callable `getDonationTaxDetails`** — ร่างแรกให้ client อ่านตรงแล้วเรียก logger แยก ซึ่ง bypass ได้ ขัด Goal ที่เขียนไว้เอง (ข้อ 6.4)
5. **สถานะที่บวกเงินคือ `verified_in_faculty`** และ **`totalConfirmedAmount` ไม่รวม `initialCarryOverAmount`** — handoff ไม่ได้ระบุ (ข้อ 7.7)
6. **หน้าจัดการกองทุน + `upsertScholarshipFund` + QR upload อยู่ในขอบเขต 2A** — ร่างแรกบอกว่าเป็นแค่ data entry แต่ทุก collection เป็น `write: if false` จึงไม่มีทางกรอกเลยนอกจาก Console
7. **QR กองทุนอยู่ Storage prefix สาธารณะแยก (`public_fund_assets/`)** — ไม่ผ่อนกฎของ `donation_slips/`
8. **ไม่ทำหน้าค้นหาย้อนหลังสำหรับผู้บริจาคใน 2A** — จะต้องเป็น public callable ที่คืนข้อมูลด้วย identifier ที่เดาได้ เพิ่มช่องโจมตีโดยไม่มีใครขอ แทนที่ด้วยคำเตือนบนใบขอบคุณให้บันทึกไว้ก่อนปิดหน้า
9. **`referenceCode` ต้องมีส่วนสุ่มต่อท้าย** (`DN-<ปี>-<ลำดับ>-<สุ่ม>`) — ลำดับล้วนเดาไล่ได้ ถ้าอนาคตมีหน้าค้นหา รหัสจะต้องเดาไม่ได้อยู่แล้ว จึงกำหนดไว้ตั้งแต่ตอนนี้
10. **`amendDonation` ห้ามแก้ `taxTrack`/`taxId`/`fundId`/ฟิลด์สลิป** — เปลี่ยน track คือย้ายข้อมูลข้าม collection และเปลี่ยนฐานความยินยอม (ข้อ 7.6)
11. **ออกแบบ fallback ไว้เผื่อให้สิทธิ์ signBlob ไม่ได้** — ส่ง bytes ผ่าน callable ตรง (ข้อ 7.4)
12. **ไม่ลบ dependency ที่ไม่ใช้ใน `package.json`** — เป็นงาน cleanup ของ Codex ถ้าทำทั้งสองฝ่ายจะชนกัน

## 11. ที่เหลือให้ผู้สร้างตัดสิน

- charset และวิธี generate `referenceCode` ให้ไม่ชนกันใน transaction (รูปแบบกำหนดไว้แล้วในข้อ 10.9)
- อัลกอริทึม `amountThaiText` (เขียนเองหรือหา lib ที่รองรับภาษาไทย)
- โครงสร้าง component ภายใน `src/donation/**` และ routing ภายใน entry `donate/`
- วิธี resize รูปฝั่ง client (canvas vs `createImageBitmap`)
- รูปแบบ `api_rate_limits` doc สำหรับ rate limit ต่อ IP
- ลำดับการตรวจระหว่าง `submissionToken` กับ slip hash
- ขอบเขตบน/ล่างของ `amount`
- กลไก job mask เลข 13 หลักหลังสิ้นปีงบ (handoff ระบุว่าต้องมี แต่ยังไม่กำหนดเวลา/วิธี)

---

## 13. ข้อบังคับเพิ่มเติมจาก security review (2026-12-09)

Reviewer สดตรวจ commit `15b2d5a` แล้วพบว่าการล็อก `donation_tax_details` อย่างเดียวไม่พอ
เพราะมีทางอื่นที่ข้อมูลชุดเดียวกันไหลออกได้ ข้อบังคับต่อไปนี้ผูกกับ Task 8–13 ทุกตัว

### 13.1 ร่องรอยการแก้ไขต้องปิดเท่ากับข้อมูลที่มันสะท้อน

`donation_amendments` เก็บ `oldValue`/`newValue` ของทุกฟิลด์ที่แก้ได้ และชุดที่แก้ได้รวม
`taxReceiptName`, `receiptDeliveryAddress`, `phone` ดังนั้นการเปิดให้อ่านตรงคือประตูที่สอง
ไปถึงข้อมูลเดียวกับที่ข้อ 6.4 ตัดสินว่าต้องปิด — **collection นี้เป็น `read: if false`**
Task 16 ต้องดึงประวัติผ่าน callable `getDonationAmendments` ที่เขียน audit ใน transaction
เดียวกับการอ่าน แบบเดียวกับ `getDonationTaxDetails` ไม่ใช่อ่านตรงด้วย client SDK

**หลักทั่วไป:** collection ใดก็ตามที่สะท้อนค่าของฟิลด์ที่อยู่ใน `donation_tax_details`
ต้องมีระดับการเข้าถึงไม่หย่อนกว่า `donation_tax_details` เอง

### 13.2 audit log ต้องไม่กลายเป็นทางอ่านที่สาม

`writeAuditLog` เดิมรับ `details?: Record<string, unknown>` แบบเปิด และ `audit_logs`
อ่านได้โดย claim `admin` ถ้า entry ของ `read_tax_details` หรือ `amend_donation` พก**ค่า**
ของฟิลด์ที่มันบันทึกไว้ด้วย ตัว audit log จะกลายเป็นทางอ่านที่ไม่ถูก audit เสียเอง
(การอ่าน audit log ไม่ถูกบันทึก)

helper ใหม่ของระบบบริจาคต้องมี payload เป็น **ชุดปิด** ไม่มีถุง `details` แบบเปิด และ
**ห้ามบรรจุค่าของข้อมูลที่อ่าน** — เก็บได้เฉพาะ `donationId`, `fieldPath`, `actorUid`,
`actorEmail`, `reason`, `serverTimestamp` การบันทึกว่า "ใครอ่านอะไรเมื่อไหร่" ไม่ต้องใช้
ตัวค่านั้นเลย

### 13.3 สิทธิ์ที่ schema ยังไม่นิ่ง ให้แคบไว้ก่อน

`fund_allocations` ยังไม่มี schema ใน 2A (ข้อ 7.2) จึงเป็น `read: if isDonationAdmin()`
เท่านั้น ถ้า 2B เพิ่ม `donationId` หรือชื่อผู้บริจาคลงไป การขยายสิทธิ์ให้
`scholarship_admin` ต้องเป็นการตัดสินใจที่มี test รองรับ ไม่ใช่สิทธิ์ที่ตกทอดมาเงียบ ๆ

### 13.4 สิ่งที่ rules ป้องกันให้ไม่ได้

`public_fund_summaries` เป็น `read: if true` และ Admin SDK เขียนข้ามทุก rules ดังนั้น
การรับประกันว่า projection นี้ไม่มี PII (ข้อ 7.10) **ขึ้นอยู่กับ Cloud Function เพียงอย่างเดียว**
ไม่มี defence-in-depth ให้ ถ้า projection เผลอคัดลอก `receivingAccountDisplay.accountNumber`
หรือ `wishMessage` ลงไป โลกทั้งใบอ่านได้และไม่มี rule ใดหยุดได้
Task 12 ต้องประกอบ projection จาก allowlist ของ field ไม่ใช่ spread เอกสารกองทุน
