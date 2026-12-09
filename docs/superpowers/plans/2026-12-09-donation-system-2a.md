# Donation System (Phase 2A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** รับบริจาคทุนการศึกษาออนไลน์ 2 track ภาษี แนบสลิป แล้วให้เจ้าหน้าที่พิมพ์แบบฟอร์ม A4 พร้อมสลิปเพื่อแนบบันทึกข้อความส่งกองคลัง

**Architecture:** Vite MPA เพิ่ม entry ที่สอง (`donate/index.html`) บน repo/Firebase project เดิม ทุก write ของบริจาคผ่าน Cloud Functions callable เท่านั้น (`allow write: if false` ทุก collection) สลิปอยู่ Firebase Storage ไม่ใช่ base64 ใน Firestore ข้อมูลภาษี 13 หลักเป็น `read: if false` อ่านได้ทางเดียวผ่าน callable ที่ลง audit ใน transaction เดียวกัน

**Tech Stack:** Vite 8 + React 19 + TypeScript + Tailwind v4 · Firebase Cloud Functions v2 (nodejs22) · Cloud Firestore named DB · Firebase Storage · `node:test` + `node:vm` สำหรับ pure logic · `@firebase/rules-unit-testing` + emulator สำหรับ rules

**Spec:** `docs/superpowers/specs/2026-12-09-donation-system-design.md`

**คู่กัน:** `docs/superpowers/specs/2026-12-09-phase0-handoff-codex.md` — Codex ทำ Phase 0 ขนานกัน อ่านข้อ 9 ของ spec ก่อนแตะไฟล์ที่ทับซ้อน

## Global Constraints

ทุก task อยู่ใต้ข้อกำหนดเหล่านี้โดยปริยาย

- ทุก function และ trigger ต้องส่ง `databaseId = 'ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0'` และ `region = 'asia-southeast1'` — named DB ไม่ใช่ `(default)` ถ้าลืม trigger จะไปฟัง `(default)` แล้วไม่ทำงาน
- ทุก callable ต้องมี `enforceAppCheck: true` และ `maxInstances`
- rate limit ต่อ IP **30 ครั้ง/ชั่วโมง** (ไม่ใช่ 5 — wifi มหาวิทยาลัยอยู่หลัง NAT ตัวเดียว)
- ทุก collection ของบริจาคใน `firestore.rules`: `allow write: if false`
- audit ต้องใช้ `FieldValue.serverTimestamp()` · **ห้าม `.catch(() => {})`** · เขียนใน transaction เดียวกับธุรกรรม
- UI ภาษาไทย · โค้ด ตัวแปร คอมเมนต์ ภาษาอังกฤษ
- tests เป็น `.cjs` ใน `tests/` · rules test อยู่ `tests/rules/`
- งานพิมพ์: `escapeHtml()` ทุกค่า **รวม `<title>`** · รอ `document.fonts.ready` **และ** `img.decode()` ก่อน `print()` ห้ามใช้ `setTimeout` คงที่ · สีเป็น **hex** ห้าม `oklch()`
- สลิป: `image/jpeg` หรือ `image/png` เท่านั้น ≤3MB ย่อ ≤1600px ตรวจด้วย **magic bytes** ไม่เชื่อ `Content-Type`
- `referenceCode` รูปแบบ `DN-<ปีการศึกษา>-<ลำดับ 4 หลัก>-<สุ่ม 4 ตัว>`
- `totalConfirmedAmount` **ไม่รวม** `initialCarryOverAmount` — แยกสองฟิลด์ รวมตอนแสดงผล
- สถานะที่บวกเงินเข้ากองทุนคือ **`verified_in_faculty`** เท่านั้น
- แก้ไฟล์ที่ทับซ้อนกับ Codex แบบ **เพิ่มต่อท้าย** ไม่จัดเรียงใหม่ ไม่ลบของเดิม ไม่ format ทั้งไฟล์
- **ห้ามลบ dependency ที่ไม่ใช้ใน `package.json`** — เป็นงาน cleanup ของ Codex
- ห้าม cache ข้อมูลภาษีลง `localStorage`/`IndexedDB`

## Review Focus

ห้ากรณีที่ spec บอกเป็นนัยแต่ไม่มี task ใดระบุไว้ และน่าจะกัดคนใช้งานจริงที่สุด แต่ละข้อมี test กำกับอยู่ใน task ที่เป็นเจ้าของโค้ด

1. **`amount` ที่ไม่ใช่จำนวนเงินที่ถูกต้อง** — `0`, ติดลบ, ทศนิยมเกิน 2 ตำแหน่ง, `'1,000'` ที่มี comma, `NaN`, `Infinity`, ค่าที่ใหญ่เกินจริง คนกรอกฟอร์มจะพิมพ์ comma แน่ และยอด `0` ไม่ควรสร้าง record ที่ไปโผล่บนบันทึกข้อความ → test ใน Task 2
2. **ยอดที่มีสตางค์และยอดหลักล้าน ในการแปลงเป็นตัวอักษรไทย** — `0.50`, `1000000`, `1000001`, `21` (ยี่สิบเอ็ด ไม่ใช่ สองสิบหนึ่ง), `11` (สิบเอ็ด) ตัวอักษรนี้พิมพ์ลงเอกสารราชการ ผิดแล้วเสียหาย → test ใน Task 3
3. **สลิปที่ magic bytes ถูกแต่เนื้อไฟล์พัง หรือเป็น polyglot** — JPEG header ตามด้วย HTML, ไฟล์ตัดครึ่ง, ไฟล์ขนาดพอดี 3MB เป๊ะ และไฟล์ 0 ไบต์ ถ้ารับไว้ หน้าพิมพ์จะแสดงสลิปไม่ขึ้นแล้วเจ้าหน้าที่พิมพ์ฟอร์มเปล่าส่งกองคลัง → test ใน Task 5
4. **กดส่งซ้ำพร้อมกัน และสลิปซ้ำที่มาพร้อมกัน** — สอง request ที่ `submissionToken` เดียวกันเข้ามาชนกัน และสองรายการต่างกันที่ `slipSha256` เดียวกันเข้ามาพร้อมกัน ถ้า transaction ไม่กัน จะได้ record ซ้ำหรือยอดกองทุนเบิ้ล → test ใน Task 8
5. **ชื่อผู้บริจาคและที่อยู่ที่ยาวหรือมีอักขระพิเศษ จนฟอร์ม A4 ล้นหน้า** — ชื่อ 200 ตัวอักษร, ที่อยู่ 5 บรรทัด, emoji, zero-width character, `<script>` ใน `donorDisplayName` ฟอร์มต้องเหลือหน้าเดียวและสลิปต้องไม่ถูกดันไปหน้า 2 → test ใน Task 6 และ Task 16

---

## File Structure

**Backend — `functions/src/donations/`** (spec เขียนว่า `donations.ts` ไฟล์เดียว แผนนี้แตกเป็นโฟลเดอร์ เพราะ logic ที่ test ได้แบบ pure ต้องแยกจาก callable ที่แตะ Firestore)

| ไฟล์ | หน้าที่ |
|---|---|
| `validation.ts` | pure — ตรวจ input ทั้ง 2 track, checksum 13 หลัก, allowlist ฟิลด์ที่ amend ได้ |
| `amountText.ts` | pure — แปลงจำนวนเงินเป็นตัวอักษรไทย |
| `fundMath.ts` | pure — transition table ยอดกองทุน |
| `slip.ts` | pure — magic bytes, sha256 |
| `referenceCode.ts` | pure — สร้าง/ตรวจรูปแบบรหัสอ้างอิง |
| `audit.ts` | helper เขียน audit ใน transaction |
| `index.ts` | callable ทั้งหมด wire เข้าด้วยกัน |

**Frontend — `src/donation/`**

| ไฟล์ | หน้าที่ |
|---|---|
| `main.tsx`, `DonateApp.tsx` | entry + route ภายใน (donor / admin) |
| `types.ts` | type ร่วมฝั่ง client |
| `donationService.ts` | wrapper เรียก callable |
| `utils/printHtml.ts` | pure — `escapeHtml`, ประกอบ HTML หน้าพิมพ์, รอ font/รูปพร้อม |
| `utils/imageResize.ts` | ย่อรูปสลิปฝั่ง client |
| `form/DonationForm.tsx`, `form/TaxTrackFields.tsx`, `form/SlipUploader.tsx`, `form/ThankYouSlipModal.tsx` | ฟอร์มผู้บริจาค |
| `admin/DonationAdminDashboard.tsx`, `admin/FundManagementSection.tsx`, `admin/AmendDonationModal.tsx`, `admin/DonationIntakePrintModal.tsx` | หน้าแอดมิน |

**Rules / config / tests**

`donate/index.html` · `storage.rules` (ใหม่) · `firestore.rules` (ต่อท้าย) · `vite.config.ts` · `firebase.json` · `package.json` · `.github/workflows/{validate,deploy}.yml` · `tests/donation-*.cjs` · `tests/rules/donation-rules.cjs`

**หมายเหตุเรื่องการ verify ฝั่ง frontend:** repo นี้ไม่มี jsdom/vitest/testing-library คอมโพเนนต์ React จึง test แบบ unit ไม่ได้ Task ฝั่ง frontend ตรวจด้วย `npm run lint` + `npm run build` + เปิดดูในเบราว์เซอร์จริง ส่วน logic ที่ต้องพิสูจน์ด้วย test ให้ดึงออกมาเป็น pure function ใน `utils/` แล้ว test ผ่าน `loadTs` pattern เดิม

**`loadTs` pattern** — tests เดิมโหลด TS ด้วย `stripTypeScriptTypes` + `node:vm` (ดู `tests/submission.cjs:8-14`) ไม่ต้อง build ก่อน test ใช้ pattern เดียวกันทุก task ที่ test pure logic

---

## Task 1: MPA build scaffold + emulator config + CI

**Files:**
- Create: `donate/index.html`, `src/donation/main.tsx`, `src/donation/DonateApp.tsx`
- Modify: `vite.config.ts` (เพิ่ม `build.rollupOptions.input`), `firebase.json` (เพิ่ม `storage` + `emulators`), `package.json` (เพิ่ม devDependency + script), `.github/workflows/validate.yml` และ `deploy.yml` (เพิ่มขั้น build functions + rules test)
- Create: `storage.rules` (เนื้อหาจริงอยู่ Task 6 — task นี้สร้างไฟล์ปฏิเสธทุกอย่างไว้ก่อน)

**Interfaces:**
- Consumes: —
- Produces: `dist/donate/index.html` จาก `npm run build` · script `npm run test:rules` · emulator ports ที่ Task 6 ใช้

- [ ] **Step 1: เพิ่ม `build.rollupOptions.input` ใน `vite.config.ts`**

เพิ่มเป็น key ใหม่ใน object ที่ `defineConfig` return แบบไม่แตะ key เดิม (`base`, `plugins`, `resolve`, `server`) ให้ `main` ชี้ `index.html` และ `donate` ชี้ `donate/index.html` ด้วย `path.resolve(__dirname, ...)`

- [ ] **Step 2: สร้าง `donate/index.html`**

คัดลอกโครงจาก `index.html` เดิม เปลี่ยน `<title>`, OG meta (`og:title`, `og:description`, `og:type`) ให้เป็นเรื่องรับบริจาค และ `<script type="module" src="../src/donation/main.tsx">` · **ปีการศึกษาใช้ 2569** (`index.html:6-9` เดิมยังเป็น 2568 — นั่นเป็นบั๊กของ Codex อย่าแก้ไฟล์นั้น)

- [ ] **Step 3: สร้าง `src/donation/main.tsx` และ `DonateApp.tsx` เป็น stub**

`main.tsx` เรียก `createRoot` แบบเดียวกับ `src/main.tsx` · `DonateApp.tsx` render ข้อความ placeholder ภาษาไทยหนึ่งบรรทัด · import `../index.css` เพื่อให้ Tailwind ทำงาน

- [ ] **Step 4: รัน build เพื่อยืนยันว่าได้สอง entry**

Run: `npm install && npm run build && ls -1 dist/index.html dist/donate/index.html`
Expected: ทั้งสองไฟล์มีอยู่ ไม่มี error

- [ ] **Step 5: เพิ่ม `storage` และ `emulators` ใน `firebase.json`**

เพิ่ม `"storage": { "rules": "storage.rules" }` และ `"emulators": { "firestore": {...}, "storage": {...}, "auth": {...}, "ui": { "enabled": false } }` เป็น key ใหม่ ไม่แตะ `firestore` และ `functions` ที่มีอยู่

- [ ] **Step 6: สร้าง `storage.rules` ที่ปฏิเสธทุกอย่าง**

`rules_version = '2'` + `match /b/{bucket}/o { match /{allPaths=**} { allow read, write: if false; } }` — Task 6 จะมาเพิ่มสามโซนทับ

- [ ] **Step 7: เพิ่ม devDependency และ script ใน `package.json`**

เพิ่ม `@firebase/rules-unit-testing` และ `firebase-tools` ใน `devDependencies` · เพิ่ม script `"test:rules": "firebase emulators:exec --only firestore,storage 'node --test tests/rules/*.cjs'"` · **ไม่ลบ dep ใดทั้งสิ้น** (ดู Global Constraints)

- [ ] **Step 8: เพิ่มขั้น CI**

ใน `validate.yml` และ `deploy.yml` เพิ่มขั้น `npm --prefix functions ci || npm --prefix functions install` และ `npm --prefix functions run build` **ก่อน** ขั้น `npm run lint` · เพิ่มขั้น `npm run test:rules` หลัง `node --test tests/*.cjs` · วางเป็นขั้นใหม่ต่อท้าย ไม่จัดเรียงขั้นเดิม

- [ ] **Step 9: ยืนยันว่า functions build ได้**

Run: `npm --prefix functions install && npm --prefix functions run build`
Expected: สร้าง `functions/lib/` ไม่มี type error

- [ ] **Step 10: Commit**

```bash
git add vite.config.ts firebase.json package.json package-lock.json storage.rules donate/ src/donation/ .github/workflows/
git commit -m "feat(donation): scaffold MPA entry, storage rules stub, emulator config, CI steps"
```

---

## Task 2: Validation — tax ID checksum + 2-track submission

**Files:**
- Create: `functions/src/donations/validation.ts`
- Test: `tests/donation-validation.cjs`

**Interfaces:**
- Consumes: `HttpsError` จาก `firebase-functions/v2/https` (inject ตอน test แบบเดียวกับ `tests/submission.cjs:25-27`)
- Produces:
  - `validateThaiTaxId(value: unknown): string` — คืนเลข 13 หลักที่สะอาด, throw `HttpsError('invalid-argument', ...)` ถ้าผิด
  - `parseAmount(value: unknown): number` — คืนจำนวนเงินเป็นสตางค์ (integer), throw ถ้าผิด
  - `validateDonationSubmission(raw: unknown): ValidatedDonation`
  - `validateAmendPatch(raw: unknown): AmendPatch`
  - `type ValidatedDonation = { fundId, academicYear, taxTrack, donorDisplayName, isAnonymousPublic, donorEmail?, donorPhone?, alumniNote?, wishMessage?, amountSatang, transferDate, transferTime, submissionToken, pdpaConsent, taxDetails?: { entityType, taxReceiptName, taxId, receiptDeliveryAddress, phone, deliveryPreference } }`
  - `type AmendPatch` — มีได้แค่ฟิลด์ใน allowlist ของ spec ข้อ 7.6

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
// tests/donation-validation.cjs
test('valid Thai tax id passes', () => {
  assert.equal(v.validateThaiTaxId('1234567890121'), '1234567890121');
});
test('tax id with wrong checksum is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('1234567890122'), /invalid-argument|เลขผู้เสียภาษี/);
});
test('tax id with non-digits is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('12345678901a1'));
});
test('tax id of all same digit is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('1111111111111'));
});
test('tax id of wrong length is rejected', () => {
  assert.throws(() => v.validateThaiTaxId('123456789012'));
});

// Review Focus 1 — amount
test('amount accepts comma-formatted string', () => {
  assert.equal(v.parseAmount('1,000'), 100000);
});
test('amount accepts two decimal places', () => {
  assert.equal(v.parseAmount('0.50'), 50);
});
test('amount rejects zero, negative, NaN, Infinity, >2dp, and absurd values', () => {
  for (const bad of [0, '0', -100, 'abc', NaN, Infinity, '1.005', 1e12, null, undefined, {}]) {
    assert.throws(() => v.parseAmount(bad), undefined, `should reject ${String(bad)}`);
  }
});

// 2-track rules
test('track 2 carrying taxId is rejected', () => {
  assert.throws(() => v.validateDonationSubmission(
    { ...base(), taxTrack: 'no_tax_deduction', taxDetails: { taxId: '1234567890121' } }), /ไม่ประสงค์|invalid-argument/);
});
test('track 2 carrying receiptDeliveryAddress is rejected', () => {
  assert.throws(() => v.validateDonationSubmission(
    { ...base(), taxTrack: 'no_tax_deduction', taxDetails: { receiptDeliveryAddress: 'x' } }));
});
test('track 1 without taxDetails is rejected', () => {
  assert.throws(() => v.validateDonationSubmission({ ...base(), taxTrack: 'tax_deduction', taxDetails: undefined }));
});
test('track 1 without donorPhone is rejected', () => {
  assert.throws(() => v.validateDonationSubmission(
    { ...base(), taxTrack: 'tax_deduction', donorPhone: undefined }));
});
test('track 2 without donorEmail passes', () => {
  const out = v.validateDonationSubmission({ ...base(), taxTrack: 'no_tax_deduction', donorEmail: undefined });
  assert.equal(out.taxTrack, 'no_tax_deduction');
  assert.equal(out.taxDetails, undefined);
});
test('unknown fields are dropped, not passed through', () => {
  const out = v.validateDonationSubmission({ ...base(), isCountedInFundPool: true, workflowStatus: 'verified_in_faculty' });
  assert.equal(out.isCountedInFundPool, undefined);
  assert.equal(out.workflowStatus, undefined);
});
test('pdpaConsent must be true', () => {
  assert.throws(() => v.validateDonationSubmission({ ...base(), pdpaConsent: false }));
});

// amend allowlist
test('amend patch rejects taxTrack, taxId, fundId and slip fields', () => {
  for (const field of ['taxTrack', 'taxId', 'fundId', 'slipStoragePath', 'slipSha256', 'referenceCode', 'submissionToken']) {
    assert.throws(() => v.validateAmendPatch({ [field]: 'x', reason: 'typo' }), undefined, field);
  }
});
test('amend patch requires a non-empty reason', () => {
  assert.throws(() => v.validateAmendPatch({ amount: '500' }));
});
test('amend patch accepts amount and taxReceiptName with reason', () => {
  const out = v.validateAmendPatch({ amount: '500', taxReceiptName: 'ก', reason: 'สลิปไม่ตรง' });
  assert.equal(out.amountSatang, 50000);
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `node --test tests/donation-validation.cjs`
Expected: FAIL — ไม่มีไฟล์ `functions/src/donations/validation.ts`

- [ ] **Step 3: implement `functions/src/donations/validation.ts`**

checksum เลข 13 หลักไทย: คูณหลักที่ 1–12 ด้วยน้ำหนัก 13 ลงมาถึง 2 ตามลำดับ รวมผล แล้ว `check = (11 - (sum % 11)) % 10` ต้องเท่ากับหลักที่ 13 · ปฏิเสธเลขที่หลักซ้ำกันทั้ง 13 ตัว

`parseAmount` รับ string ที่มี comma ได้ ตัด comma แล้วตรวจด้วย regex ว่าเป็นตัวเลขทศนิยมไม่เกิน 2 ตำแหน่ง แปลงเป็นสตางค์ด้วยการคูณ 100 แล้ว `Math.round` เพื่อเลี่ยง float error · ช่วงที่รับ: 1 สตางค์ ถึง 100,000,000.00 บาท

`validateDonationSubmission` ใช้ **allowlist** ไม่ใช่ blocklist — ประกอบ object ใหม่จากฟิลด์ที่รู้จักเท่านั้น ไม่ spread input เข้ามา

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `node --test tests/donation-validation.cjs`
Expected: PASS ทุก test

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/validation.ts tests/donation-validation.cjs
git commit -m "feat(donation): add 2-track submission validation and Thai tax id checksum"
```

---

## Task 3: Thai baht amount text

**Files:**
- Create: `functions/src/donations/amountText.ts`
- Test: `tests/donation-amount-text.cjs`

**Interfaces:**
- Consumes: —
- Produces: `amountToThaiText(amountSatang: number): string` — รับสตางค์ (integer) คืนข้อความไทย

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
test('whole baht', () => {
  assert.equal(a.amountToThaiText(500000), 'ห้าพันบาทถ้วน');
  assert.equal(a.amountToThaiText(100), 'หนึ่งบาทถ้วน');
});
// Review Focus 2 — สตางค์ หลักล้าน และ เอ็ด/ยี่
test('satang', () => {
  assert.equal(a.amountToThaiText(50), 'ห้าสิบสตางค์');
  assert.equal(a.amountToThaiText(150), 'หนึ่งบาทห้าสิบสตางค์');
  assert.equal(a.amountToThaiText(1), 'หนึ่งสตางค์');
});
test('et and yi forms', () => {
  assert.equal(a.amountToThaiText(1100), 'สิบเอ็ดบาทถ้วน');
  assert.equal(a.amountToThaiText(2100), 'ยี่สิบเอ็ดบาทถ้วน');
  assert.equal(a.amountToThaiText(2000), 'ยี่สิบบาทถ้วน');
  assert.equal(a.amountToThaiText(10100), 'หนึ่งร้อยเอ็ดบาทถ้วน');
});
test('millions', () => {
  assert.equal(a.amountToThaiText(100000000), 'หนึ่งล้านบาทถ้วน');
  assert.equal(a.amountToThaiText(100000100), 'หนึ่งล้านหนึ่งบาทถ้วน');
  assert.equal(a.amountToThaiText(1200000000), 'สิบสองล้านบาทถ้วน');
});
test('rejects non-integer and negative satang', () => {
  assert.throws(() => a.amountToThaiText(1.5));
  assert.throws(() => a.amountToThaiText(-100));
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `node --test tests/donation-amount-text.cjs`
Expected: FAIL

- [ ] **Step 3: implement `functions/src/donations/amountText.ts`**

กฎภาษาไทยที่ signature ไม่ได้กำหนด จึงระบุไว้: หลักสิบค่า 2 อ่าน `ยี่สิบ` · หลักหน่วยค่า 1 ที่อยู่หลังหลักสิบขึ้นไปอ่าน `เอ็ด` · เลขเกิน 7 หลักให้ตัดส่วนที่เกินออกอ่านเป็น `ล้าน` แบบ recursive · สตางค์ 0 ลงท้าย `บาทถ้วน` · สตางค์ไม่เป็น 0 ลงท้าย `สตางค์` และถ้าบาทเป็น 0 ไม่ต้องมีคำว่าบาท

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `node --test tests/donation-amount-text.cjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/amountText.ts tests/donation-amount-text.cjs
git commit -m "feat(donation): add Thai baht amount-to-text conversion"
```

---

## Task 4: Fund transition math

**Files:**
- Create: `functions/src/donations/fundMath.ts`
- Test: `tests/donation-fund-math.cjs`

**Interfaces:**
- Consumes: —
- Produces:
  - `type WorkflowStatus = 'submitted' | 'verified_in_faculty' | 'memo_forwarded' | 'rejected'`
  - `type FundDelta = { amountDelta: number; countDelta: number; nextIsCounted: boolean }`
  - `fundDelta(from: WorkflowStatus, to: WorkflowStatus, isCounted: boolean, amountSatang: number): FundDelta`
  - `totalRaised(fund: { initialCarryOverAmount: number; totalConfirmedAmount: number }): number`

- [ ] **Step 1: เขียน test ที่ล้ม — ครอบ transition table ทุกช่องใน spec ข้อ 7.7**

```js
const A = 500000;
test('submitted to verified adds', () => {
  assert.deepEqual(f.fundDelta('submitted', 'verified_in_faculty', false, A),
    { amountDelta: A, countDelta: 1, nextIsCounted: true });
});
test('submitted to rejected changes nothing', () => {
  assert.deepEqual(f.fundDelta('submitted', 'rejected', false, A),
    { amountDelta: 0, countDelta: 0, nextIsCounted: false });
});
test('verified to memo_forwarded changes nothing and stays counted', () => {
  assert.deepEqual(f.fundDelta('verified_in_faculty', 'memo_forwarded', true, A),
    { amountDelta: 0, countDelta: 0, nextIsCounted: true });
});
test('verified back to submitted subtracts', () => {
  assert.deepEqual(f.fundDelta('verified_in_faculty', 'submitted', true, A),
    { amountDelta: -A, countDelta: -1, nextIsCounted: false });
});
test('verified to rejected subtracts', () => {
  assert.deepEqual(f.fundDelta('verified_in_faculty', 'rejected', true, A),
    { amountDelta: -A, countDelta: -1, nextIsCounted: false });
});
test('memo_forwarded to rejected subtracts', () => {
  assert.deepEqual(f.fundDelta('memo_forwarded', 'rejected', true, A),
    { amountDelta: -A, countDelta: -1, nextIsCounted: false });
});
test('same status twice is a no-op', () => {
  for (const s of ['submitted', 'verified_in_faculty', 'memo_forwarded', 'rejected']) {
    const d = f.fundDelta(s, s, s === 'verified_in_faculty' || s === 'memo_forwarded', A);
    assert.equal(d.amountDelta, 0, s);
    assert.equal(d.countDelta, 0, s);
  }
});
test('decision follows isCounted not status, so a stale counted flag still settles', () => {
  // status says submitted but flag says counted: moving to rejected must still subtract
  assert.equal(f.fundDelta('submitted', 'rejected', true, A).amountDelta, -A);
  // status says verified but flag says not counted: moving to memo must not subtract
  assert.equal(f.fundDelta('verified_in_faculty', 'memo_forwarded', false, A).amountDelta, 0);
});
test('unknown status is rejected', () => {
  assert.throws(() => f.fundDelta('submitted', 'void', false, A));
});
test('totalRaised sums carry-over and confirmed', () => {
  assert.equal(f.totalRaised({ initialCarryOverAmount: 1000, totalConfirmedAmount: 2500 }), 3500);
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `node --test tests/donation-fund-math.cjs`
Expected: FAIL

- [ ] **Step 3: implement `functions/src/donations/fundMath.ts`**

ตัดสินจาก `isCounted` เทียบกับ "สถานะปลายทางควรนับหรือไม่" (`to === 'verified_in_faculty' || to === 'memo_forwarded'`) ไม่ใช่จาก `from` — ทำให้กดซ้ำกี่ครั้งก็ได้ผลเดียวกัน (idempotent) ตามที่ spec ต้องการ

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `node --test tests/donation-fund-math.cjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/fundMath.ts tests/donation-fund-math.cjs
git commit -m "feat(donation): add idempotent fund balance transition math"
```

---

## Task 5: Slip magic bytes + hash + reference code

**Files:**
- Create: `functions/src/donations/slip.ts`, `functions/src/donations/referenceCode.ts`
- Test: `tests/donation-slip.cjs`

**Interfaces:**
- Consumes: `node:crypto`
- Produces:
  - `type SlipImageType = 'image/jpeg' | 'image/png'`
  - `detectSlipImageType(bytes: Uint8Array): SlipImageType` — throw `HttpsError` ถ้าไม่ใช่ JPEG/PNG ที่สมบูรณ์
  - `sha256Hex(bytes: Uint8Array): string`
  - `MAX_SLIP_BYTES: number` = `3 * 1024 * 1024`
  - `formatReferenceCode(academicYear: string, sequence: number, randomPart: string): string`
  - `generateRandomPart(): string` — 4 ตัวจาก Crockford base32 โดยใช้ `crypto.randomBytes`

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
const JPEG = Buffer.from([0xFF,0xD8,0xFF,0xE0]);
const JPEG_EOI = Buffer.from([0xFF,0xD9]);
const PNG = Buffer.from([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A]);
const PNG_IEND = Buffer.from('IEND\xae\x42\x60\x82', 'binary');

test('accepts complete jpeg and png', () => {
  assert.equal(s.detectSlipImageType(Buffer.concat([JPEG, Buffer.alloc(100), JPEG_EOI])), 'image/jpeg');
  assert.equal(s.detectSlipImageType(Buffer.concat([PNG, Buffer.alloc(100), PNG_IEND])), 'image/png');
});
// Review Focus 3 — polyglot, truncated, empty, boundary
test('rejects html masquerading as an image', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.from('<html><script>alert(1)</script>')));
});
test('rejects jpeg header followed by html body', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.concat([JPEG, Buffer.from('<script>x</script>')])));
});
test('rejects truncated jpeg with no end marker', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.concat([JPEG, Buffer.alloc(100)])));
});
test('rejects truncated png with no IEND', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.concat([PNG, Buffer.alloc(100)])));
});
test('rejects empty and tiny buffers', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.alloc(0)));
  assert.throws(() => s.detectSlipImageType(Buffer.from([0xFF])));
});
test('rejects pdf and gif', () => {
  assert.throws(() => s.detectSlipImageType(Buffer.from('%PDF-1.4')));
  assert.throws(() => s.detectSlipImageType(Buffer.from('GIF89a')));
});
test('MAX_SLIP_BYTES is exactly 3MB', () => {
  assert.equal(s.MAX_SLIP_BYTES, 3145728);
});
test('sha256Hex is stable and 64 hex chars', () => {
  const h = s.sha256Hex(Buffer.from('abc'));
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(h, s.sha256Hex(Buffer.from('abc')));
  assert.notEqual(h, s.sha256Hex(Buffer.from('abd')));
});
test('reference code format', () => {
  assert.equal(r.formatReferenceCode('2569', 1, 'A7KQ'), 'DN-2569-0001-A7KQ');
  assert.equal(r.formatReferenceCode('2569', 1234, 'A7KQ'), 'DN-2569-1234-A7KQ');
});
test('random part is 4 chars from the Crockford alphabet and varies', () => {
  const set = new Set(Array.from({ length: 50 }, () => r.generateRandomPart()));
  for (const v of set) assert.match(v, /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{4}$/);
  assert.ok(set.size > 1, 'should not be constant');
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `node --test tests/donation-slip.cjs`
Expected: FAIL

- [ ] **Step 3: implement ทั้งสองไฟล์**

`detectSlipImageType` ตรวจทั้งหัวและท้ายไฟล์ — JPEG ต้องเริ่ม `FF D8 FF` และจบ `FF D9` · PNG ต้องเริ่มด้วย 8 ไบต์ signature และมี chunk `IEND` ท้ายไฟล์ · ขั้นต่ำ 64 ไบต์ การตรวจท้ายไฟล์เป็นสิ่งที่กัน polyglot และไฟล์ตัดครึ่ง ซึ่งการตรวจแค่หัวไฟล์ทำไม่ได้

`generateRandomPart` ใช้ `crypto.randomBytes` ไม่ใช่ `Math.random` และ map ด้วย modulo บน alphabet 32 ตัวของ Crockford (ตัด I, L, O, U)

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `node --test tests/donation-slip.cjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/slip.ts functions/src/donations/referenceCode.ts tests/donation-slip.cjs
git commit -m "feat(donation): add slip magic-byte validation, hashing, reference codes"
```

---

## Task 6: Print HTML helpers

**Files:**
- Create: `src/donation/utils/printHtml.ts`
- Test: `tests/donation-print-html.cjs`

**Interfaces:**
- Consumes: —
- Produces:
  - `escapeHtml(value: unknown): string`
  - `buildPrintDocument(opts: { title: string; bodyHtml: string; styleTags: string }): string` — ประกอบเอกสาร A4 เต็มใบ `<title>` ถูก escape
  - `waitForPrintReady(doc: Document): Promise<void>` — รอ `doc.fonts.ready` และ `img.decode()` ของทุก `<img>`
  - `truncateForPrint(value: string, max: number): string`

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
// Review Focus 5 — ค่าที่หลุดเข้า HTML และค่าที่ยาวเกินหน้า
test('escapeHtml neutralizes html metacharacters', () => {
  assert.equal(p.escapeHtml('<script>alert(1)</script>'),
    '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(p.escapeHtml(`"' & <>`), '&quot;&#39; &amp; &lt;&gt;');
});
test('escapeHtml handles null, undefined and numbers', () => {
  assert.equal(p.escapeHtml(null), '');
  assert.equal(p.escapeHtml(undefined), '');
  assert.equal(p.escapeHtml(500), '500');
});
test('title is escaped in the built document', () => {
  const html = p.buildPrintDocument({ title: 'ก</title><script>x</script>', bodyHtml: '', styleTags: '' });
  assert.ok(!html.includes('<script>x</script>'), 'script must not survive');
  assert.ok(html.includes('&lt;script&gt;'));
});
test('built document declares A4 portrait and no oklch colors', () => {
  const html = p.buildPrintDocument({ title: 't', bodyHtml: '<p>x</p>', styleTags: '' });
  assert.ok(html.includes('size: A4 portrait'));
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!/oklch\(/.test(html), 'must not emit oklch colors');
});
test('truncateForPrint caps long values and leaves short ones alone', () => {
  assert.ok(p.truncateForPrint('ก'.repeat(300), 200).length <= 200);
  assert.equal(p.truncateForPrint('สั้น', 200), 'สั้น');
});
test('zero-width and bidi control characters are stripped', () => {
  assert.equal(p.escapeHtml('ก​ข‮ค'), 'กขค');
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `node --test tests/donation-print-html.cjs`
Expected: FAIL

- [ ] **Step 3: implement `src/donation/utils/printHtml.ts`**

`escapeHtml` แปลง `& < > " '` และ **ลบอักขระ zero-width กับ bidi control** (`​-‏`, `‪-‮`, `⁦-⁩`) ซึ่งทำให้เอกสารพิมพ์ออกมาสลับทิศหรือซ่อนข้อความได้

`buildPrintDocument` ฝัง `@page { size: A4 portrait; margin: 10mm }` และ `print-color-adjust: exact` ตามแบบ `ApplicationSlipModal.tsx:280-290` แต่ **สีทุกค่าเป็น hex**

`waitForPrintReady` ทำ `await doc.fonts.ready` แล้ว `await Promise.all([...doc.images].map(img => img.decode().catch(() => {})))` — `catch` ที่นี่ยอมได้เพราะเป็นการรอให้รูปพร้อม ไม่ใช่ audit

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `node --test tests/donation-print-html.cjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/donation/utils/printHtml.ts tests/donation-print-html.cjs
git commit -m "feat(donation): add escaped A4 print document builder"
```

---

## Task 7: Firestore + Storage rules with emulator tests

**Files:**
- Modify: `firestore.rules` (ต่อท้าย block เดิม), `storage.rules` (แทน stub จาก Task 1)
- Create: `tests/rules/donation-rules.cjs`

**Interfaces:**
- Consumes: helper `isAdmin()` ที่มีอยู่ใน `firestore.rules` · helper `isDonationAdmin()` / `isScholarshipAdmin()` ที่ Codex จะส่งมอบ — **ถ้ายังไม่มีตอนทำ task นี้ ให้เขียนไว้เองในบล็อกของบริจาค แล้วลบออกตอน rebase เมื่อ Codex merge** (ดู spec ข้อ 9.1)
- Produces: rules ที่ Task 8–13 พึ่งพา

- [ ] **Step 1: เขียน rules emulator test ที่ล้ม**

```js
// tests/rules/donation-rules.cjs — ใช้ @firebase/rules-unit-testing
// contexts: anon, donationAdmin {donation_admin:true}, scholarshipAdmin {scholarship_admin:true}, admin {admin:true}

test('nobody can write any donation collection', async () => {
  for (const ctx of [anon, donationAdmin, scholarshipAdmin, admin]) {
    for (const path of ['donations/d1', 'donation_tax_details/d1', 'scholarship_funds/f1',
                        'used_slip_hashes/h1', 'donation_amendments/a1', 'fund_allocations/al1',
                        'public_fund_summaries/f1']) {
      await assertFails(setDoc(doc(ctx.firestore(), path), { x: 1 }));
    }
  }
});
test('nobody can read donation_tax_details, not even admin', async () => {
  for (const ctx of [anon, donationAdmin, scholarshipAdmin, admin]) {
    await assertFails(getDoc(doc(ctx.firestore(), 'donation_tax_details/d1')));
  }
});
test('scholarship_admin cannot read donations', async () => {
  await assertFails(getDoc(doc(scholarshipAdmin.firestore(), 'donations/d1')));
});
test('donation_admin and admin can read donations', async () => {
  await assertSucceeds(getDoc(doc(donationAdmin.firestore(), 'donations/d1')));
  await assertSucceeds(getDoc(doc(admin.firestore(), 'donations/d1')));
});
test('anon cannot read donations', async () => {
  await assertFails(getDoc(doc(anon.firestore(), 'donations/d1')));
});
test('anon can read public_fund_summaries', async () => {
  await assertSucceeds(getDoc(doc(anon.firestore(), 'public_fund_summaries/f1')));
});
test('scholarship_admin can read scholarship_funds but anon cannot', async () => {
  await assertSucceeds(getDoc(doc(scholarshipAdmin.firestore(), 'scholarship_funds/f1')));
  await assertFails(getDoc(doc(anon.firestore(), 'scholarship_funds/f1')));
});

// storage
test('anon can read public_fund_assets but not donation_slips', async () => {
  await assertSucceeds(getBytes(ref(anon.storage(), 'public_fund_assets/f1.png')));
  await assertFails(getBytes(ref(anon.storage(), 'donation_slips/2569/d1.jpg')));
});
test('scholarship_admin cannot read donation_slips, donation_admin can', async () => {
  await assertFails(getBytes(ref(scholarshipAdmin.storage(), 'donation_slips/2569/d1.jpg')));
  await assertSucceeds(getBytes(ref(donationAdmin.storage(), 'donation_slips/2569/d1.jpg')));
});
test('nobody can write any storage path, including staging_slips', async () => {
  for (const ctx of [anon, donationAdmin, admin]) {
    for (const path of ['staging_slips/t1.jpg', 'donation_slips/2569/d1.jpg', 'public_fund_assets/f1.png']) {
      await assertFails(uploadBytes(ref(ctx.storage(), path), new Uint8Array([1])));
    }
  }
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `npm run test:rules`
Expected: FAIL — ยังไม่มี rules ของบริจาค

- [ ] **Step 3: เพิ่มบล็อกบริจาคต่อท้าย `firestore.rules`**

เพิ่มเป็นก้อนเดียวต่อท้าย `match` ตัวสุดท้ายที่มีอยู่ **ไม่แทรกกลางไฟล์** เพื่อลด conflict กับ Codex · ทุก collection `allow write: if false` · `donation_tax_details` **`allow read: if false`** ด้วย

- [ ] **Step 4: เขียน `storage.rules` สามโซนตาม spec ข้อ 7.4**

`public_fund_assets/**` read `true` write `false` · `staging_slips/**` read/write `false` · `donation_slips/**` read `isDonationAdmin()` write `false`

- [ ] **Step 5: รัน test ให้ผ่าน**

Run: `npm run test:rules`
Expected: PASS ทุก test

- [ ] **Step 6: Commit**

```bash
git add firestore.rules storage.rules tests/rules/
git commit -m "feat(donation): add callable-only firestore and storage rules with emulator tests"
```

---

## Task 8: Audit helper + `submitDonation`

**Files:**
- Create: `functions/src/donations/audit.ts`, `functions/src/donations/index.ts`
- Modify: `functions/src/index.ts` (เพิ่มบรรทัด `export * from './donations/index.js';` **ท้ายไฟล์เท่านั้น**)
- Test: `tests/rules/donation-submit.cjs` (emulator — ใช้ Firestore จริงใน emulator)

**Interfaces:**
- Consumes: ทุกอย่างจาก Task 2–5
- Produces:
  - `writeDonationAudit(tx: Transaction, entry: { action: string; actor: string; actorUid?: string; target: string; details?: Record<string, unknown> }): void` — เขียนใน transaction ที่ส่งมา ใช้ `FieldValue.serverTimestamp()` **ไม่มี `.catch`**
  - callable `submitDonation` — รับ `{ donation, slip: { stagingPath } | { bytesBase64 } }` คืน `{ referenceCode, donationId, amountThaiText }`

- [ ] **Step 1: เขียน emulator test ที่ล้ม**

```js
// Review Focus 4 — idempotency และ slip ซ้ำ ที่เข้ามาพร้อมกัน
test('same submissionToken twice creates one donation and returns the same reference', async () => {
  const a = await submitDonation(payload());
  const b = await submitDonation(payload());           // token เดิม
  assert.equal(a.referenceCode, b.referenceCode);
  assert.equal((await countDonations()), 1);
});
test('two concurrent submits with the same token create one donation', async () => {
  const [a, b] = await Promise.allSettled([submitDonation(payload()), submitDonation(payload())]);
  assert.equal(await countDonations(), 1);
  const ok = [a, b].filter(r => r.status === 'fulfilled');
  assert.ok(ok.length >= 1);
});
test('a slip hash already used is rejected', async () => {
  await submitDonation(payload({ token: 't1' }));
  await assert.rejects(() => submitDonation(payload({ token: 't2' })), /สลิป|already-exists/);
});
test('two concurrent submits with the same slip hash create one donation', async () => {
  await Promise.allSettled([
    submitDonation(payload({ token: 't1' })),
    submitDonation(payload({ token: 't2' })),   // สลิปเดียวกัน
  ]);
  assert.equal(await countDonations(), 1);
});
test('track 1 writes donation_tax_details, track 2 does not', async () => {
  const t1 = await submitDonation(payload({ track: 'tax_deduction' }));
  assert.ok(await taxDetailsExists(t1.donationId));
  const t2 = await submitDonation(payload({ track: 'no_tax_deduction', token: 't9' }));
  assert.equal(await taxDetailsExists(t2.donationId), false);
});
test('new donation starts at submitted, not counted, and adds nothing to the fund', async () => {
  const r = await submitDonation(payload());
  const d = await getDonation(r.donationId);
  assert.equal(d.workflowStatus, 'submitted');
  assert.equal(d.isCountedInFundPool, false);
  assert.equal((await getFund('f1')).totalConfirmedAmount, 0);
});
test('createdAt is a server timestamp, not a client value', async () => {
  const r = await submitDonation(payload({ createdAt: '1999-01-01T00:00:00Z' }));
  const d = await getDonation(r.donationId);
  assert.ok(d.createdAt.toMillis() > Date.parse('2026-01-01'));
});
test('submitting writes one audit record with a server timestamp', async () => {
  const r = await submitDonation(payload());
  const logs = await auditFor(r.donationId);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].action, 'submit_donation');
  assert.ok(logs[0].timestamp);
});
test('a slip whose bytes are not a real image is rejected', async () => {
  await assert.rejects(() => submitDonation(payload({ slipBytes: Buffer.from('<html>') })));
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `npm run test:rules`
Expected: FAIL

- [ ] **Step 3: implement `audit.ts` และ `submitDonation` ใน `donations/index.ts`**

ทั้งหมดอยู่ใน **transaction เดียว**: `tx.create(usedSlipHashRef)` เป็นตัวกันสลิปซ้ำแบบ atomic (ใช้ `create` ไม่ใช่ `set` เพื่อให้ล้มถ้ามีแล้ว) · idempotency ใช้ doc id ที่ derive จาก `submissionToken` แล้ว `tx.create` เช่นกัน ถ้า `already-exists` ให้อ่าน doc เดิมคืนไปแทนที่จะ throw · `createdAt`/`updatedAt` ใช้ `FieldValue.serverTimestamp()` ไม่เชื่อ client · ย้ายสลิปจาก `staging_slips/` ไป `donation_slips/{year}/{id}.{ext}` **หลัง** transaction สำเร็จ

ถ้า P3 (สิทธิ์ signBlob) ยืนยันแล้วว่าไม่ได้ ให้รับ `bytesBase64` ตรงตาม fallback ใน spec ข้อ 7.4 แล้วข้าม Task 13

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `npm run test:rules && npm --prefix functions run build`
Expected: PASS และ build ผ่าน

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/ functions/src/index.ts tests/rules/
git commit -m "feat(donation): add submitDonation with transactional idempotency and slip dedup"
```

---

## Task 9: `getDonationTaxDetails`

**Files:**
- Modify: `functions/src/donations/index.ts`
- Test: `tests/rules/donation-tax-access.cjs`

**Interfaces:**
- Consumes: `writeDonationAudit` (Task 8)
- Produces: callable `getDonationTaxDetails({ donationId, purpose: 'view' | 'print' })` → `{ taxDetails }` · สิทธิ์ `donation_admin`/`admin` เท่านั้น

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
test('donation_admin gets tax details and an audit record is written', async () => {
  const out = await callAs(donationAdmin, 'getDonationTaxDetails', { donationId, purpose: 'view' });
  assert.equal(out.taxDetails.taxId, '1234567890121');
  const logs = await auditFor(donationId, 'read_tax_details');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].details.purpose, 'view');
});
test('purpose print is audited as print_intake_form', async () => {
  await callAs(donationAdmin, 'getDonationTaxDetails', { donationId, purpose: 'print' });
  assert.equal((await auditFor(donationId, 'print_intake_form')).length, 1);
});
test('scholarship_admin is denied', async () => {
  await assert.rejects(() => callAs(scholarshipAdmin, 'getDonationTaxDetails', { donationId, purpose: 'view' }),
    /permission-denied/);
});
test('anonymous caller is denied', async () => {
  await assert.rejects(() => callAs(anon, 'getDonationTaxDetails', { donationId, purpose: 'view' }));
});
test('a denied call writes no audit record', async () => {
  const before = (await auditFor(donationId, 'read_tax_details')).length;
  await assert.rejects(() => callAs(scholarshipAdmin, 'getDonationTaxDetails', { donationId, purpose: 'view' }));
  assert.equal((await auditFor(donationId, 'read_tax_details')).length, before);
});
test('a track 2 donation returns no tax details', async () => {
  const out = await callAs(donationAdmin, 'getDonationTaxDetails', { donationId: track2Id, purpose: 'view' });
  assert.equal(out.taxDetails, null);
});
test('an invalid purpose is rejected', async () => {
  await assert.rejects(() => callAs(donationAdmin, 'getDonationTaxDetails', { donationId, purpose: 'export' }));
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `npm run test:rules`
Expected: FAIL

- [ ] **Step 3: implement `getDonationTaxDetails`**

อ่าน `donation_tax_details/{donationId}` ด้วย admin SDK (ซึ่งข้าม rules ได้ ขณะที่ client ถูก `read: if false` ปิดไว้) และ `writeDonationAudit` **ใน transaction เดียวกัน** — audit ที่เขียนไม่ได้ ต้องทำให้การอ่านล้มไปด้วย นี่คือสิ่งที่ทำให้ audit bypass ไม่ได้ตาม spec ข้อ 6.4

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `npm run test:rules`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/index.ts tests/rules/donation-tax-access.cjs
git commit -m "feat(donation): serve tax details only via audited callable"
```

---

## Task 10: `updateDonationWorkflowStatus`

**Files:**
- Modify: `functions/src/donations/index.ts`
- Test: `tests/rules/donation-workflow.cjs`

**Interfaces:**
- Consumes: `fundDelta` (Task 4), `writeDonationAudit` (Task 8)
- Produces: callable `updateDonationWorkflowStatus({ donationId, toStatus, internalMemoRef?, staffNotes? })` → `{ workflowStatus, fundTotalConfirmedAmount }`

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
test('verifying adds the amount and the donor count once', async () => {
  await verify(donationId);
  const f = await getFund('f1');
  assert.equal(f.totalConfirmedAmount, 500000);
  assert.equal(f.confirmedDonorCount, 1);
});
test('verifying twice does not double count', async () => {
  await verify(donationId);
  await verify(donationId);
  assert.equal((await getFund('f1')).totalConfirmedAmount, 500000);
});
test('rejecting after verifying subtracts back to zero', async () => {
  await verify(donationId);
  await setStatus(donationId, 'rejected');
  const f = await getFund('f1');
  assert.equal(f.totalConfirmedAmount, 0);
  assert.equal(f.confirmedDonorCount, 0);
});
test('memo_forwarded does not change the total and stamps memoForwardedAt', async () => {
  await verify(donationId);
  await setStatus(donationId, 'memo_forwarded', { internalMemoRef: 'ศ.ม. 123' });
  const d = await getDonation(donationId);
  assert.equal((await getFund('f1')).totalConfirmedAmount, 500000);
  assert.equal(d.internalMemoRef, 'ศ.ม. 123');
  assert.ok(d.memoForwardedAt);
});
test('two concurrent verifies count only once', async () => {
  await Promise.allSettled([verify(donationId), verify(donationId)]);
  assert.equal((await getFund('f1')).totalConfirmedAmount, 500000);
});
test('scholarship_admin cannot change status', async () => {
  await assert.rejects(() => callAs(scholarshipAdmin, 'updateDonationWorkflowStatus',
    { donationId, toStatus: 'verified_in_faculty' }), /permission-denied/);
});
test('an unknown status is rejected', async () => {
  await assert.rejects(() => setStatus(donationId, 'void'));
});
test('there is no hard delete callable', async () => {
  assert.equal(typeof fns.deleteDonation, 'undefined');
});
test('every status change writes an audit record carrying from and to', async () => {
  await verify(donationId);
  const log = (await auditFor(donationId, 'change_workflow_status'))[0];
  assert.equal(log.details.from, 'submitted');
  assert.equal(log.details.to, 'verified_in_faculty');
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `npm run test:rules`
Expected: FAIL

- [ ] **Step 3: implement `updateDonationWorkflowStatus`**

transaction เดียวที่: อ่าน donation + fund, เรียก `fundDelta`, `tx.update` ทั้งสอง doc ด้วย `FieldValue.increment(delta)`, เขียน audit · `memoForwardedAt` ตั้งเมื่อเข้าสถานะ `memo_forwarded` เท่านั้น

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `npm run test:rules`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/index.ts tests/rules/donation-workflow.cjs
git commit -m "feat(donation): add idempotent workflow status transitions with fund accounting"
```

---

## Task 11: `amendDonation` + `releaseSlipHash`

**Files:**
- Modify: `functions/src/donations/index.ts`
- Test: `tests/rules/donation-amend.cjs`

**Interfaces:**
- Consumes: `validateAmendPatch` (Task 2), `writeDonationAudit` (Task 8)
- Produces:
  - callable `amendDonation({ donationId, patch, reason })` → `{ amendmentCount, fundTotalConfirmedAmount }`
  - callable `releaseSlipHash({ donationId, reason })` → `{ released: true }`

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
test('amending the amount while counted adjusts the fund by the delta', async () => {
  await verify(donationId);                                  // +5000.00
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  assert.equal((await getFund('f1')).totalConfirmedAmount, 400000);
  assert.equal((await getFund('f1')).confirmedDonorCount, 1); // count ไม่เปลี่ยน
});
test('amending the amount while not counted leaves the fund alone', async () => {
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  assert.equal((await getFund('f1')).totalConfirmedAmount, 0);
});
test('amending recomputes amountThaiText', async () => {
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  assert.equal((await getDonation(donationId)).amountThaiText, 'สี่พันบาทถ้วน');
});
test('each amendment writes a record with old and new values', async () => {
  await amend(donationId, { amount: '4000' }, 'สลิปไม่ตรง');
  const [a] = await amendmentsFor(donationId);
  assert.equal(a.fieldPath, 'amount');
  assert.equal(a.oldValue, 500000);
  assert.equal(a.newValue, 400000);
  assert.equal(a.reason, 'สลิปไม่ตรง');
  assert.ok(a.amendedByEmail);
  assert.equal((await getDonation(donationId)).amendmentCount, 1);
});
test('amending taxTrack, taxId, fundId or slip fields is rejected', async () => {
  for (const patch of [{ taxTrack: 'no_tax_deduction' }, { taxId: '1234567890121' },
                       { fundId: 'f2' }, { slipSha256: 'x' }, { referenceCode: 'DN-1' }]) {
    await assert.rejects(() => amend(donationId, patch, 'ลอง'), undefined, JSON.stringify(patch));
  }
});
test('amending without a reason is rejected', async () => {
  await assert.rejects(() => amend(donationId, { amount: '4000' }, ''));
});
test('amending a track 1 receipt name updates donation_tax_details', async () => {
  await amend(donationId, { taxReceiptName: 'ชื่อใหม่' }, 'พิมพ์ผิด');
  const out = await callAs(donationAdmin, 'getDonationTaxDetails', { donationId, purpose: 'view' });
  assert.equal(out.taxDetails.taxReceiptName, 'ชื่อใหม่');
});
test('scholarship_admin cannot amend', async () => {
  await assert.rejects(() => callAs(scholarshipAdmin, 'amendDonation',
    { donationId, patch: { amount: '1' }, reason: 'x' }), /permission-denied/);
});
test('releasing a slip hash lets the same slip be submitted again', async () => {
  await assert.rejects(() => submitDonation(payload({ token: 't2' })));
  await callAs(donationAdmin, 'releaseSlipHash', { donationId, reason: 'ให้กรอกใหม่' });
  const again = await submitDonation(payload({ token: 't2' }));
  assert.ok(again.referenceCode);
});
test('releasing a slip hash requires a reason and is audited', async () => {
  await assert.rejects(() => callAs(donationAdmin, 'releaseSlipHash', { donationId, reason: '' }));
  await callAs(donationAdmin, 'releaseSlipHash', { donationId, reason: 'ให้กรอกใหม่' });
  assert.equal((await auditFor(donationId, 'release_slip_hash')).length, 1);
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `npm run test:rules`
Expected: FAIL

- [ ] **Step 3: implement `amendDonation` และ `releaseSlipHash`**

transaction เดียวที่: อ่าน donation (+ tax details ถ้า patch แตะ) และ fund, คำนวณ delta ของ `amount` เฉพาะเมื่อ `isCountedInFundPool === true`, `tx.update` ทุก doc, `tx.create` หนึ่ง `donation_amendments` doc **ต่อหนึ่งฟิลด์ที่เปลี่ยน**, `increment(amendmentCount)`, เขียน audit · แก้ `amount` ต้องคำนวณ `amountThaiText` ใหม่

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `npm run test:rules`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/index.ts tests/rules/donation-amend.cjs
git commit -m "feat(donation): add audited amendment flow with fund delta adjustment"
```

---

## Task 12: Fund management + public summary sync

**Files:**
- Modify: `functions/src/donations/index.ts`
- Test: `tests/rules/donation-funds.cjs`

**Interfaces:**
- Consumes: `totalRaised` (Task 4), `writeDonationAudit` (Task 8)
- Produces:
  - callable `upsertScholarshipFund({ fundId?, fund })` → `{ fundId }` · สิทธิ์ `admin` เท่านั้น
  - callable `createFundQrUploadUrl({ fundId, contentType })` → `{ uploadUrl, assetPath }` · สิทธิ์ `admin`
  - trigger `syncPublicFundSummary` — `onDocumentWritten` บน `scholarship_funds/{fundId}` **ต้องส่ง `database: databaseId` และ `region`** (เทียบ `functions/src/index.ts:67-71`)

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
test('admin can create a fund and it gets a public summary', async () => {
  const { fundId } = await callAs(admin, 'upsertScholarshipFund', { fund: validFund() });
  await waitForTrigger();
  const s = await getPublicSummary(fundId);
  assert.equal(s.title, validFund().title);
  assert.equal(s.totalRaisedAmount, validFund().initialCarryOverAmount);
});
test('the public summary carries no donor data and no account number', async () => {
  const s = await getPublicSummary(fundId);
  for (const k of ['receivingAccountDisplay', 'donorEmail', 'wishMessage', 'allocatedAmount']) {
    assert.equal(s[k], undefined, k);
  }
});
test('totalRaisedAmount is carry-over plus confirmed, and the two stay separate on the fund', async () => {
  // carryOver 100000, then verify a 500000 donation
  await verify(donationId);
  await waitForTrigger();
  assert.equal((await getFund(fundId)).totalConfirmedAmount, 500000);
  assert.equal((await getFund(fundId)).initialCarryOverAmount, 100000);
  assert.equal((await getPublicSummary(fundId)).totalRaisedAmount, 600000);
});
test('donation_admin and scholarship_admin cannot upsert a fund', async () => {
  for (const ctx of [donationAdmin, scholarshipAdmin]) {
    await assert.rejects(() => callAs(ctx, 'upsertScholarshipFund', { fund: validFund() }), /permission-denied/);
  }
});
test('a fund with a negative target or carry-over is rejected', async () => {
  await assert.rejects(() => callAs(admin, 'upsertScholarshipFund', { fund: { ...validFund(), targetAmount: -1 } }));
  await assert.rejects(() => callAs(admin, 'upsertScholarshipFund', { fund: { ...validFund(), initialCarryOverAmount: -1 } }));
});
test('upserting a fund does not reset totalConfirmedAmount', async () => {
  await verify(donationId);
  await callAs(admin, 'upsertScholarshipFund', { fundId, fund: { ...validFund(), title: 'ชื่อใหม่' } });
  assert.equal((await getFund(fundId)).totalConfirmedAmount, 500000);
});
test('the QR upload path lands under public_fund_assets', async () => {
  const { assetPath } = await callAs(admin, 'createFundQrUploadUrl', { fundId, contentType: 'image/png' });
  assert.match(assetPath, /^public_fund_assets\//);
});
test('a QR content type other than png or jpeg is rejected', async () => {
  await assert.rejects(() => callAs(admin, 'createFundQrUploadUrl', { fundId, contentType: 'image/svg+xml' }));
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `npm run test:rules`
Expected: FAIL

- [ ] **Step 3: implement ทั้งสาม**

`upsertScholarshipFund` ต้อง **ไม่แตะ** `totalConfirmedAmount`, `allocatedAmount`, `confirmedDonorCount` — ฟิลด์เหล่านั้นเป็นของระบบบัญชี ไม่ใช่ของฟอร์มตั้งค่า · `syncPublicFundSummary` เขียนเฉพาะฟิลด์ที่ spec ข้อ 7.10 ระบุ ด้วย allowlist ไม่ใช่ copy ทั้ง doc

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `npm run test:rules && npm --prefix functions run build`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/index.ts tests/rules/donation-funds.cjs
git commit -m "feat(donation): add fund management and PII-free public summary sync"
```

---

## Task 13: `createSlipUploadUrl` + rate limiting

**Files:**
- Modify: `functions/src/donations/index.ts`
- Test: `tests/rules/donation-upload.cjs`

**Interfaces:**
- Consumes: `MAX_SLIP_BYTES` (Task 5)
- Produces: callable `createSlipUploadUrl({ contentType })` → `{ uploadUrl, stagingPath, expiresAt }` · public + App Check + rate limit

**ก่อนเริ่ม:** ยืนยัน P3 (สิทธิ์ `roles/iam.serviceAccountTokenCreator`) ถ้าไม่ได้ **ข้าม task นี้ทั้งหมด** และใช้ fallback `bytesBase64` ใน Task 8 แล้วบันทึกเหตุผลไว้ใน spec

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
test('returns a staging path and an expiry about ten minutes out', async () => {
  const out = await callAnon('createSlipUploadUrl', { contentType: 'image/jpeg' });
  assert.match(out.stagingPath, /^staging_slips\//);
  const mins = (Date.parse(out.expiresAt) - Date.now()) / 60000;
  assert.ok(mins > 8 && mins < 12, `got ${mins} minutes`);
});
test('a content type other than jpeg or png is rejected', async () => {
  for (const ct of ['application/pdf', 'image/gif', 'image/svg+xml', 'text/html', '']) {
    await assert.rejects(() => callAnon('createSlipUploadUrl', { contentType: ct }), undefined, ct);
  }
});
test('staging paths are unguessable and never collide', async () => {
  const paths = new Set();
  for (let i = 0; i < 20; i++) paths.add((await callAnon('createSlipUploadUrl', { contentType: 'image/png' })).stagingPath);
  assert.equal(paths.size, 20);
});
test('the 31st call from one ip within an hour is rejected but the 30th is not', async () => {
  for (let i = 0; i < 30; i++) await callAnon('createSlipUploadUrl', { contentType: 'image/png' }, { ip: '1.2.3.4' });
  await assert.rejects(() => callAnon('createSlipUploadUrl', { contentType: 'image/png' }, { ip: '1.2.3.4' }),
    /resource-exhausted/);
});
test('a different ip is not affected by another ip hitting the limit', async () => {
  for (let i = 0; i < 30; i++) await callAnon('createSlipUploadUrl', { contentType: 'image/png' }, { ip: '1.2.3.4' });
  await assert.doesNotReject(() => callAnon('createSlipUploadUrl', { contentType: 'image/png' }, { ip: '5.6.7.8' }));
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `npm run test:rules`
Expected: FAIL

- [ ] **Step 3: implement `createSlipUploadUrl`**

`getSignedUrl` แบบ v4 action `write` อายุ 10 นาที ผูก `contentType` ไว้ใน signature เพื่อให้อัปโหลดด้วย type อื่นไม่ได้ · `stagingPath` ใช้ `crypto.randomUUID()` · rate limit ต่อ IP ใช้ `api_rate_limits` collection แบบเดียวกับ `enforceRateLimit` ที่มีอยู่ (`functions/src/index.ts`) แต่ตั้ง **30 ครั้ง / 3600000 ms**

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `npm run test:rules`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add functions/src/donations/index.ts tests/rules/donation-upload.cjs
git commit -m "feat(donation): add rate-limited signed slip upload urls"
```

---

## Task 14: Client service + donor form + slip upload

**Files:**
- Create: `src/donation/types.ts`, `src/donation/donationService.ts`, `src/donation/utils/imageResize.ts`, `src/donation/form/DonationForm.tsx`, `src/donation/form/TaxTrackFields.tsx`, `src/donation/form/SlipUploader.tsx`
- Modify: `src/donation/DonateApp.tsx`
- Test: `tests/donation-client.cjs`

**Interfaces:**
- Consumes: callable ทั้งหมดจาก Task 8–13 · `db`/`auth` จาก `src/firebase.ts` (ใช้ตัวเดิม ห้ามสร้าง app ใหม่)
- Produces:
  - `submitDonation(input: DonationFormInput): Promise<{ referenceCode, donationId, amountThaiText }>`
  - `resizeSlipImage(file: File, maxEdge: number): Promise<{ blob: Blob; contentType: string }>`
  - `donationFormErrors(input: DonationFormInput): Record<string, string>` — pure, mirror ของ validation ฝั่ง server เพื่อให้ผู้ใช้เห็น error ก่อนส่ง

- [ ] **Step 1: เขียน test ที่ล้มสำหรับ logic ที่ test ได้**

```js
test('track 2 with tax fields filled reports an error before submitting', () => {
  const e = c.donationFormErrors({ ...base(), taxTrack: 'no_tax_deduction', taxId: '1234567890121' });
  assert.ok(e.taxId);
});
test('track 1 requires taxId, address and phone', () => {
  const e = c.donationFormErrors({ ...base(), taxTrack: 'tax_deduction', taxId: '', receiptDeliveryAddress: '', donorPhone: '' });
  assert.ok(e.taxId && e.receiptDeliveryAddress && e.donorPhone);
});
test('a comma-formatted amount is accepted and zero is not', () => {
  assert.equal(c.donationFormErrors({ ...base(), amount: '1,000' }).amount, undefined);
  assert.ok(c.donationFormErrors({ ...base(), amount: '0' }).amount);
});
test('pdpa consent is required', () => {
  assert.ok(c.donationFormErrors({ ...base(), pdpaConsent: false }).pdpaConsent);
});
test('a valid form of each track reports no errors', () => {
  assert.deepEqual(c.donationFormErrors(base()), {});
  assert.deepEqual(c.donationFormErrors(track1()), {});
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `node --test tests/donation-client.cjs`
Expected: FAIL

- [ ] **Step 3: implement service, resize และ form**

`donationService.ts` ใช้ `httpsCallable` ชี้ region `asia-southeast1` · `resizeSlipImage` ย่อด้านยาวสุดเหลือ 1600px ด้วย canvas แล้ว export เป็น jpeg quality 0.85 (PNG ที่เป็น screenshot สลิปมักเล็กกว่าเมื่อเป็น jpeg) ถ้าได้ขนาดเกิน `MAX_SLIP_BYTES` ให้ลด quality ลงเป็นขั้น

ฟอร์มตามผัง spec ข้อ 7.11 · เลือก track ก่อน แล้วค่อยแสดงฟิลด์ของ track นั้น · แสดง `receivingAccountDisplay` และ QR ของกองทุนที่เลือก · **`DonateApp.tsx` ต้องไม่ subscribe `public_applications`** อ่านแค่ `public_fund_summaries`

- [ ] **Step 4: รัน test และ build**

Run: `node --test tests/donation-client.cjs && npm run lint && npm run build`
Expected: PASS ทั้งหมด

- [ ] **Step 5: ยืนยันว่าหน้า donate ไม่แตะ `public_applications`**

Run: `grep -rn "public_applications" src/donation/ donate/ || echo "clean"`
Expected: `clean`

- [ ] **Step 6: Commit**

```bash
git add src/donation/ tests/donation-client.cjs
git commit -m "feat(donation): add donor form, client service, slip resize"
```

---

## Task 15: Thank-you slip on screen

**Files:**
- Create: `src/donation/form/ThankYouSlipModal.tsx`
- Modify: `src/donation/form/DonationForm.tsx`

**Interfaces:**
- Consumes: `buildPrintDocument`, `escapeHtml`, `waitForPrintReady` (Task 6) · ผลลัพธ์จาก `submitDonation` (Task 14)
- Produces: `<ThankYouSlipModal result={SubmitResult} fund={PublicFundSummary} onClose={() => void} />`

- [ ] **Step 1: implement `ThankYouSlipModal`**

แสดงรหัสอ้างอิง ยอดเงินเป็นเลขและตัวอักษรไทย วันเวลาโอน ชื่อกองทุน และ **คำเตือนภาษาไทยว่าระบบไม่ส่งอีเมลและไม่มีหน้าค้นหาย้อนหลัง โปรดบันทึกหรือพิมพ์หน้านี้ไว้** (spec ข้อ 4 ระบุว่าการที่ผู้บริจาคไม่ได้อะไรกลับไปคือความล้มเหลว) · ปุ่ม `[พิมพ์]` และ `[บันทึก PDF]` ผ่าน `buildPrintDocument` + `waitForPrintReady` · **ไม่แสดงเลขผู้เสียภาษีและที่อยู่บนใบนี้** และไม่เก็บอะไรลง `localStorage`

- [ ] **Step 2: ยืนยันว่าไม่มีการ cache ข้อมูลภาษี**

Run: `grep -rn "localStorage\|sessionStorage\|indexedDB" src/donation/ || echo "clean"`
Expected: `clean`

- [ ] **Step 3: build และเปิดดูจริง**

Run: `npm run lint && npm run build && npm run dev`
Expected: build ผ่าน · เปิด `http://localhost:3000/donate/` กรอกฟอร์มทั้งสอง track แล้วกดพิมพ์ ได้ใบขอบคุณหน้าเดียวที่อ่านออก

- [ ] **Step 4: Commit**

```bash
git add src/donation/
git commit -m "feat(donation): add printable on-screen thank-you slip"
```

---

## Task 16: Admin dashboard + fund management UI

**Files:**
- Create: `src/donation/admin/DonationAdminDashboard.tsx`, `src/donation/admin/FundManagementSection.tsx`, `src/donation/admin/AmendDonationModal.tsx`
- Modify: `src/donation/DonateApp.tsx` (เพิ่ม route admin ผ่าน `React.lazy`)

**Interfaces:**
- Consumes: callable ทุกตัวจาก Task 9–13
- Produces: `<DonationAdminDashboard />` · route `/donate/#admin`

- [ ] **Step 1: implement dashboard**

ตารางรายการบริจาค (รหัสอ้างอิง ชื่อ ยอด วันโอน สถานะ) + ตัวกรองตามสถานะและกองทุน · ปุ่มเปลี่ยนสถานะตาม transition table ของ spec ข้อ 7.7 · **โหลดข้อมูลภาษีผ่าน `getDonationTaxDetails` เท่านั้น ห้าม query `donation_tax_details` ตรง** · `FundManagementSection` ฟอร์มตั้งค่ากองทุน + อัปโหลด QR · `AmendDonationModal` บังคับกรอกเหตุผลก่อนบันทึก และแสดงประวัติ `donation_amendments`

- [ ] **Step 2: ยืนยันว่าไม่มีการอ่าน collection ภาษีตรง**

Run: `grep -rn "donation_tax_details" src/ | grep -v "getDonationTaxDetails" || echo "clean"`
Expected: `clean`

- [ ] **Step 3: build และเปิดดูจริง**

Run: `npm run lint && npm run build`
Expected: PASS · เปิด `/donate/#admin` ด้วยบัญชีที่มี claim `donation_admin` เห็นรายการ เปลี่ยนสถานะได้ ยอดกองทุนขยับถูกต้อง

- [ ] **Step 4: Commit**

```bash
git add src/donation/
git commit -m "feat(donation): add donation admin dashboard, fund management, amend modal"
```

---

## Task 17: A4 intake print form

**Files:**
- Create: `src/donation/admin/DonationIntakePrintModal.tsx`
- Modify: `src/donation/admin/DonationAdminDashboard.tsx` (เพิ่มปุ่มพิมพ์ โหลด modal ด้วย `React.lazy`)
- Test: `tests/donation-print-layout.cjs`

**Interfaces:**
- Consumes: `buildPrintDocument`, `escapeHtml`, `truncateForPrint` (Task 6) · `getDonationTaxDetails` (Task 9)
- Produces:
  - `<DonationIntakePrintModal donationId={string} onClose={() => void} />`
  - `buildIntakeFormHtml(data: IntakeFormData): string` — pure, export แยกเพื่อให้ test ได้

- [ ] **Step 1: เขียน test ที่ล้ม**

```js
// Review Focus 5 — ค่าที่ยาว อักขระพิเศษ และสลิปต้องอยู่หน้าเดียวกัน
test('a script tag in the donor name does not survive into the form', () => {
  const html = p.buildIntakeFormHtml(data({ donorDisplayName: '<script>alert(1)</script>' }));
  assert.ok(!html.includes('<script>alert(1)</script>'));
});
test('a 300-character name and a five-line address are truncated', () => {
  const html = p.buildIntakeFormHtml(data({ donorDisplayName: 'ก'.repeat(300), receiptDeliveryAddress: 'ข\n'.repeat(5) }));
  assert.ok(!html.includes('ก'.repeat(201)));
});
test('the slip image is capped so it cannot push past one page', () => {
  const html = p.buildIntakeFormHtml(data());
  assert.ok(html.includes('max-height: 125mm'));
  assert.ok(html.includes('object-fit: contain'));
});
test('the form emits no oklch color', () => {
  assert.ok(!/oklch\(/.test(p.buildIntakeFormHtml(data())));
});
test('track 1 shows the 13-digit id in separated boxes', () => {
  const html = p.buildIntakeFormHtml(data({ taxTrack: 'tax_deduction', taxId: '1234567890121' }));
  assert.ok(html.includes('1234567890121') || html.match(/>1<[\s\S]*>2<[\s\S]*>1</));
});
test('track 2 shows the no-deduction line and never a tax id box', () => {
  const html = p.buildIntakeFormHtml(data({ taxTrack: 'no_tax_deduction' }));
  assert.ok(html.includes('ไม่ประสงค์ขอลดหย่อนภาษี'));
  assert.ok(!html.includes('เลขผู้เสียภาษี'));
});
test('the form carries the reference code, the memo number blank and a signature line', () => {
  const html = p.buildIntakeFormHtml(data());
  assert.ok(html.includes('DN-2569-0001-A7KQ'));
  assert.ok(html.includes('เลขที่บันทึกข้อความ'));
  assert.ok(html.includes('ผู้ตรวจ'));
});
test('the amount appears as digits and as Thai text', () => {
  const html = p.buildIntakeFormHtml(data({ amountSatang: 500000, amountThaiText: 'ห้าพันบาทถ้วน' }));
  assert.ok(html.includes('5,000.00'));
  assert.ok(html.includes('ห้าพันบาทถ้วน'));
});
```

- [ ] **Step 2: รัน test ให้เห็นว่าล้ม**

Run: `node --test tests/donation-print-layout.cjs`
Expected: FAIL

- [ ] **Step 3: implement modal และ `buildIntakeFormHtml`**

เลย์เอาต์ตามผัง spec ข้อ 7.12 · โหลดสลิปด้วย `getBlob()` แล้วแปลงเป็น object URL (ต้องมี P4 — CORS) · `escapeHtml` ทุกค่า · ชื่อไฟล์ `แบบฟอร์มรับบริจาค_<ref>_<name>.pdf` · เรียก `getDonationTaxDetails` ด้วย `purpose: 'print'` เพื่อให้การพิมพ์ลง audit · `URL.revokeObjectURL()` ตอน unmount

- [ ] **Step 4: รัน test ให้ผ่าน**

Run: `node --test tests/donation-print-layout.cjs && npm run lint && npm run build`
Expected: PASS

- [ ] **Step 5: พิมพ์จริงเพื่อยืนยันว่าหน้าเดียว**

กดพิมพ์จากหน้าแอดมินทั้ง track 1 และ track 2 รวมถึงเคสชื่อยาวและที่อยู่ 5 บรรทัด
Expected: preview แสดง **1 หน้า** และเห็นรูปสลิปในหน้าเดียวกัน

- [ ] **Step 6: Commit**

```bash
git add src/donation/admin/ tests/donation-print-layout.cjs
git commit -m "feat(donation): add single-page A4 intake form with slip"
```

---

## Task 18: Full verification and rebase onto Phase 0

**Files:**
- Modify: `docs/superpowers/specs/2026-12-09-donation-system-design.md` (บันทึกว่าเลือกทางหลักหรือ fallback ของสลิป และผล P1–P5)

**Interfaces:**
- Consumes: ทุก task
- Produces: branch ที่พร้อม review

- [ ] **Step 1: รัน acceptance criteria ทั้งชุดตาม spec ข้อ 8**

```bash
npm run lint && npm run build && npm --prefix functions run build && node --test tests/*.cjs && npm run test:rules
```
Expected: ผ่านทั้งหมด · `dist/index.html` และ `dist/donate/index.html` มีอยู่ทั้งคู่

- [ ] **Step 2: ยืนยันข้อห้ามด้วย grep**

```bash
grep -rn "catch(() => {})" functions/src/donations/ && echo "FAIL: audit swallows errors" || echo "ok: no swallowed audit"
grep -rn "oklch" src/donation/ && echo "FAIL: oklch in print path" || echo "ok: no oklch"
grep -rn "public_applications" src/donation/ donate/ && echo "FAIL" || echo "ok"
grep -rn "localStorage\|indexedDB" src/donation/ && echo "FAIL" || echo "ok"
echo "onCall: $(grep -c 'onCall(' functions/src/donations/index.ts) | appCheck: $(grep -c 'enforceAppCheck: true' functions/src/donations/index.ts) | maxInstances: $(grep -c 'maxInstances' functions/src/donations/index.ts)"
grep -c "databaseId\|region" functions/src/donations/index.ts
```
Expected: บรรทัด `ok` ทั้งหมด · จำนวน `enforceAppCheck: true` และ `maxInstances` **เท่ากับ** จำนวน `onCall(` และ `databaseId`/`region` ปรากฏในทุก function และ trigger

- [ ] **Step 3: rebase ทับ Phase 0 ของ Codex**

```bash
git fetch origin && git rebase origin/main
```
ตอนแก้ conflict: เก็บงานของ Codex ไว้ แล้วใส่ส่วนของบริจาคกลับเข้าไปตามตาราง spec ข้อ 9.3 · ถ้า Codex ส่งมอบ `isDonationAdmin()`/`isScholarshipAdmin()` แล้ว **ลบ helper ชั่วคราวที่เขียนไว้ใน Task 7 ออก**

- [ ] **Step 4: รัน acceptance criteria ซ้ำหลัง rebase**

Run: คำสั่งเดียวกับ Step 1
Expected: ผ่านทั้งหมดอีกครั้ง

- [ ] **Step 5: บันทึกผลการตัดสินใจลง spec**

อัปเดต spec ข้อ 5.2 ด้วยสถานะจริงของ P1–P5 และข้อ 7.4 ด้วยว่าใช้ทางหลัก (signed URL) หรือ fallback (bytes ผ่าน callable)

- [ ] **Step 6: Commit**

```bash
git add docs/superpowers/specs/
git commit -m "docs(donation): record infrastructure decisions and rebase result"
```
