# ส่งมอบงาน Phase 2A ระบบรับบริจาค ให้ Codex

เขียนวันที่ 9 ธ.ค. 2569 โดย Claude ผู้ทำ Phase 2A
PR: https://github.com/phashara/student-scholarship-management/pull/12 branch `donation-2a`

---

## สถานะ: หลังบ้าน deploy ขึ้นโครงการจริงแล้ว เหลือ CORS กับการ merge

| สิ่งที่ทำ | สถานะ | หมายเหตุ |
|---|---|---|
| Cloud Functions 10 ตัว | **live** | nodejs22 asia-southeast1 |
| `firestore.rules` | **released** | |
| Composite index 3 ตัว | **deployed** | เข้าฐาน `ai-studio-fe3c4a48…` ถูกต้อง |
| `storage.rules` | **released** | |
| Storage bucket | **สร้างแล้ว** | `alpine-insight-1t3g1.firebasestorage.app` asia-southeast1 Regional |
| CORS ของ bucket | **ยังไม่ได้ตั้ง** | คำสั่งอยู่ข้างล่าง |
| merge PR #12 | **ยังไม่ merge** | `validate` ผ่าน MERGEABLE |

ฟังก์ชันที่ deploy: `submitDonation` `getDonationTaxDetails` `updateDonationWorkflowStatus`
`amendDonation` `releaseSlipHash` `upsertScholarshipFund` `createFundQrUploadUrl`
`syncPublicFundSummary` `createSlipUploadUrl` `getDonationAmendments`

---

## สิ่งที่ต้องรู้ก่อนแตะอะไร มิฉะนั้นจะพัง

### 1. ห้าม deploy functions ทั้งหมดพร้อมกัน

`functions/src/index.ts` ของ `donation-2a` มี `export * from './donations/index.js'` ซึ่งพาฟังก์ชันบริจาค
10 ตัวเข้ามา ส่วน branch C2 ไม่มี

**ถ้า deploy จาก branch C2 ด้วย `--only functions` เฉย ๆ firebase จะถามลบฟังก์ชันบริจาคทั้ง 10 ตัว**
ให้ระบุชื่อฟังก์ชันที่ต้องการเสมอ เช่น

```
npx firebase deploy --project alpine-insight-1t3g1 --only functions:updateApplication
```

ทางกลับกันไม่เป็นปัญหา เพราะ branch นี้มีฟังก์ชันของ C1 ครบอยู่แล้ว

### 2. `functions/.env` จำเป็นต่อการ deploy และไม่อยู่ใน git

`defineString('BOOTSTRAP_ADMIN_EMAILS', …)` ทำให้ `firebase deploy --non-interactive` ล้มถ้าไม่มีค่า
ผมสร้าง `functions/.env` ไว้ในเครื่องผู้ใช้ด้วยค่า

```
BOOTSTRAP_ADMIN_EMAILS=
```

ค่าว่างแปลว่า**ปฏิเสธการ bootstrap admin ทุกกรณี** ซึ่งเป็นค่า default ที่ประกาศในโค้ดเอง
ผมตรวจแล้วว่า `bootstrapFirstAdmin` ยังไม่เคย deploy ขึ้นโครงการนี้ จึงไม่ได้ทับค่าของใคร
`.gitignore` มี `.env*` อยู่แล้ว ไฟล์นี้จึงไม่ถูก commit — checkout ใหม่ต้องสร้างเอง

### 3. โครงการมีฐาน Firestore หลายฐานปนกัน

โครงการ `alpine-insight-1t3g1` (ชื่อแสดงผล `ai-builder-project`) มีฐานอย่างน้อย 7 ฐานของแอปคนละตัว
ฐานที่ระบบนี้ใช้คือ **`ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0`**

ระวังฐานชื่อ `ai-studio-nusocialsciences-254cc783…` ซึ่งฟังดูเหมือนเป็นของคณะสังคมศาสตร์มากกว่า
แต่**ไม่ใช่ฐานที่ใช้จริง** ฐานที่ถูกต้องคือฐานที่มี `scholarship_applications` อยู่

ผมตรวจ Eventarc แล้วยืนยันว่า `syncPublicFundSummary` ผูกกับฐานที่ถูกต้อง ไม่ใช่ `(default)`
ถ้าแก้ trigger ใด ๆ ต้องใส่ `database:` เสมอ — ถ้าลืม จะ deploy ผ่านอย่างเรียบร้อยแล้ว**ไม่ทำงานเลย**

---

## งานที่เหลือ เรียงตามลำดับ

### ก. ตั้ง CORS ของ bucket (ยังไม่ทำ)

เครื่องผู้ใช้ไม่มี `gcloud` และ Console ไม่มีหน้าแก้ CORS
ทางที่ง่ายที่สุดคือเปิด Cloud Shell ใน Console (authorize ไว้แล้ว) แล้ววางคำสั่งนี้

```
printf '[{"origin":["https://phashara.github.io","http://localhost:3000"],"method":["GET"],"maxAgeSeconds":3600,"responseHeader":["Content-Type"]}]' > cors.json && gcloud storage buckets update gs://alpine-insight-1t3g1.firebasestorage.app --cors-file=cors.json && gcloud storage buckets describe gs://alpine-insight-1t3g1.firebasestorage.app --format="value(cors_config)"
```

**หมายเหตุ: Cloud Shell terminal ไม่รับข้อความยาวจาก browser automation รับแค่การกดปุ่มทีละตัว**
ผมลองแล้วไม่สำเร็จ ต้องให้ผู้ใช้วางเอง หรือหาทางอื่น

ไม่ตั้งก็ใช้งานได้ แบบฟอร์ม A4 จะพิมพ์โดยเว้นช่องสลิปพร้อมข้อความอธิบาย ไม่ได้ล้มทั้งหน้า
แต่เจ้าหน้าที่ต้องพิมพ์สลิปแยกทุกใบ

**ทางเลือกที่ตัดปัญหาถาวร**: แก้ `DonationIntakePrintModal` ให้ดึงสลิปผ่าน callable ที่คืน base64
แทน `getBlob` ตรงจาก bucket จะไม่ต้องใช้ CORS อีกเลย แต่เป็นงานเขียนโค้ดที่ต้องทดสอบใหม่

### ข. merge PR #12

หลังบ้าน deploy แล้ว จึง merge ได้ทันที `deploy.yml` จะ publish frontend ขึ้น GitHub Pages ให้เอง

**ข้อควรรู้: `deploy.yml` ไม่มีขั้น `firebase deploy` เลย** CI publish แค่ `dist/` ขึ้น GitHub Pages
หลังบ้านต้องสั่ง deploy เองทุกครั้ง

### ค. App Check — อย่าเพิ่งกด Enforce

ผมอ่าน Metrics จาก Console วันนี้

| | verified | unverified |
|---|---|---|
| Cloud Firestore | 23% | **77%** |
| Authentication | 0% | 100% |

**กด Enforce ตอนนี้ คำขอ 77% จะถูกบล็อก แอปนิสิตเดิมจะพังเกือบทั้งหมด**

สาเหตุที่น่าจะเป็น: `initializeAppCheck` ใน `src/firebase.ts` ขอ token แบบ async แต่แอปอ่าน Firestore
ทันทีตอนโหลด คำขอชุดแรกจึงไปก่อน token มาถึง บวกกับ `public_applications` และ `timeline_configs`
เป็น `read: if true` ใครก็อ่านได้โดยไม่มี token ซึ่งนับเป็น unverified ทั้งหมด
**เป็นงานแยกที่ต้องแก้ก่อน ไม่ใช่งานของ Phase 2A**

สิ่งที่ตรวจแล้วเรียบร้อย: แอป `ai-studio-applet-webapp` ลงทะเบียนใน App Check แล้ว provider
Fraud Defense และ key อนุญาตโดเมน `phashara.github.io` ตรงกับ GitHub Pages

**callable ของระบบบริจาคตั้ง `enforceAppCheck: true` ในตัวเอง ซึ่งทำงานแยกจากสวิตช์บน Console**
สวิตช์นั้นคุมการเข้าถึง Firestore/Storage ตรง ๆ เท่านั้น

### ง. P3 signed URL (ข้ามได้)

`createSlipUploadUrl` ใช้ v4 signed URL ซึ่งต้องการ `roles/iam.serviceAccountTokenCreator`
บน service account ของฟังก์ชัน ถ้าไม่มี การ sign จะล้มและโค้ด**ใช้ทางสำรองอัตโนมัติ** (ส่ง bytes ผ่าน callable)
ระบบจึงทำงานได้โดยไม่ต้องให้สิทธิ์นี้

```
gcloud iam service-accounts add-iam-policy-binding 1021459386782-compute@developer.gserviceaccount.com --role=roles/iam.serviceAccountTokenCreator --member=serviceAccount:1021459386782-compute@developer.gserviceaccount.com
```

---

## การตัดสินใจที่ผมทำเอง และอาจต้องทบทวน

**1. เผยแพร่เลขบัญชีใน `public_fund_summaries` ซึ่งขัดกับรายการฟิลด์ใน spec 7.10**

spec 7.11 วางบัญชีและ QR ไว้ในฟอร์มของผู้บริจาคที่ยัง**ไม่ได้ล็อกอิน** ถ้าไม่เผยแพร่ ผู้บริจาคจะถูกขอให้
แนบสลิปของการโอนที่เขาไม่มีทางโอนได้ ข้อห้ามใน 7.10 เป็นเรื่องข้อมูล**ผู้บริจาค**ทั้งหมด
(ชื่อ ยอดรายคน ข้อความอวยพร) ส่วนบัญชีเป็นของคณะเองที่ประกาศบนโปสเตอร์อยู่แล้ว

ทำเป็น allowlist ซ้อน allowlist: `bankName` `accountName` `accountNumber` และ `qrAssetPath`
ที่ต้องอยู่ใต้ prefix `public_fund_assets/` เท่านั้น อัปเดต spec 7.10 ให้ตรงกับที่ทำแล้ว

**2. Storage bucket อยู่ที่ asia-southeast1 ซึ่งไม่อยู่ในชั้นฟรี**

ตัวเลือก default ของ Firebase คือ US-EAST1 ซึ่งอยู่ในชั้นฟรี ผมเลือก Singapore เพราะสลิปโอนเงิน
มีชื่อและข้อมูลบัญชีของผู้บริจาค การเก็บในสิงคโปร์ป้องกันตัวได้ดีกว่าภายใต้ PDPA และอยู่ภูมิภาคเดียวกับ
Firestore กับ Functions ผู้ใช้อนุมัติแล้ว **เปลี่ยน location ไม่ได้ ต้องสร้าง bucket ใหม่ทั้งอัน**

**3. ความสูงรูปสลิปบนแบบฟอร์ม A4 จำกัด 105mm ไม่ใช่ 125mm ตาม spec**

ลดเองจากการวัดหน้าที่ render จริง เพื่อกันไม่ให้แบบฟอร์มล้นไปหน้าสอง เป็น Minor ข้อเดียวที่เหลือ
และตั้งใจไม่แก้

---

## วิธีรันชุดทดสอบ

```
npm --prefix functions run build          # ต้องรันก่อนเสมอ เทสต์โหลดจาก functions/lib/
node --test tests/*.cjs                   # 260 ข้อ
PATH="/opt/homebrew/opt/openjdk/bin:$PATH" npm run test:rules   # 114 ข้อ ต้องใช้ Java
npm run lint                              # tsc --noEmit
npm run build
```

OpenJDK เป็น keg-only ต้องใส่ `PATH` เอง ไม่งั้น emulator ไม่ขึ้น

**`npm --prefix functions run build` ต้องรันก่อน unit test เสมอ** เพราะเทสต์บางไฟล์โหลด
`functions/lib/` ถ้า build ค้างเก่า ผลเขียวจะไม่มีความหมาย

---

## ผลการตรวจสอบล่าสุด

unit 260/260 · emulator 114/114 · lint ผ่าน · build ผ่าน · PR `validate` ผ่าน

ผ่านรีวิวทั้ง branch โดยผู้รีวิวที่ไม่เคยเห็นโค้ด พบ Critical 2 Important 8 Minor 10
แก้แล้ว 19 ข้อ แต่ละข้อเขียนเทสต์ให้ล้มก่อนจึงแก้ เหลือข้อเดียวที่ตั้งใจไม่แก้ (ความสูงสลิป)

บันทึกคำตัดสินทุกข้ออยู่ที่ `.superpowers/sdd/2026-12-09-donation-system-2a/progress.md`
ซึ่ง git ไม่ติดตาม อยู่เฉพาะในเครื่องผู้ใช้

คู่มือ go-live เดิมอยู่ที่ `docs/phase2a-golive.md`
