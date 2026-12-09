# Phase 2A — ขั้นตอนขึ้นระบบรับบริจาค

เอกสารนี้ครอบคลุมเฉพาะสิ่งที่ **เจ้าของโปรเจกต์ต้องทำเอง** เพราะต้องใช้สิทธิ์ Owner/Editor
บน Firebase Console หรือ gcloud ซึ่ง agent ทำแทนไม่ได้และไม่ควรทำแทน

ค่าที่ใช้ตลอดเอกสารนี้ อ่านมาจากไฟล์จริงในโปรเจกต์:

| ค่า | ที่มา |
|---|---|
| Project ID | `alpine-insight-1t3g1` (`firebase-applet-config.json`) |
| Storage bucket | `alpine-insight-1t3g1.firebasestorage.app` |
| Region ของ Functions | `asia-southeast1` (`functions/src/donations/index.ts`) |
| Firestore database | `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0` (named instance, ไม่ใช่ `(default)`) |
| โดเมนหน้าเว็บ | `https://phashara.github.io` (GitHub Pages ของ repo นี้) |

---

## ข้อควรรู้ก่อนเริ่ม: CI ไม่ได้ deploy หลังบ้าน

`.github/workflows/deploy.yml` build และส่งขึ้น GitHub Pages **เฉพาะ `dist/`**
ไม่มีขั้นตอน `firebase deploy` อยู่ในนั้นเลย

แปลว่าถ้า merge branch แล้วปล่อยไว้ จะได้หน้าบริจาคที่เปิดได้ แต่กดส่งแล้วพัง
เพราะ Cloud Functions ที่หน้านั้นเรียกยังไม่มีอยู่จริง

**ลำดับที่ถูกต้องคือ deploy หลังบ้านให้เสร็จก่อน แล้วค่อย merge**

---

## P2 — เปิด App Check enforcement (ทำก่อนเพื่อน)

เร่งที่สุดในสี่ข้อ เพราะเป็นทั้งมาตรการกันคนยิงถล่มและเป็นตัวคุมค่าใช้จ่ายบน Blaze
โค้ดฝั่ง callable ตั้ง `enforceAppCheck: true` ครบทั้ง 9 ตัวแล้ว แต่จะไม่มีผลจนกว่าจะเปิดที่ Console

ที่ Firebase Console → App Check:

1. ลงทะเบียน web app ด้วย reCAPTCHA Enterprise (โปรเจกต์มี key อยู่แล้วจาก Phase 1)
2. กด **Enforce** ที่ **Cloud Firestore**
3. กด **Enforce** ที่ **Cloud Functions**

ระวัง: เปิด enforcement แล้วแอปนิสิตเดิมที่ยังไม่ได้ตั้ง App Check token จะใช้งานไม่ได้ทันที
ถ้าไม่แน่ใจ ให้ดูหน้า App Check → Metrics ก่อน ว่ามี request ที่ไม่มี token เหลืออยู่เท่าไร
แล้วค่อยกด Enforce เมื่อตัวเลขนั้นเป็นศูนย์

---

## P3 — ให้สิทธิ์สร้าง signed URL

ไม่ทำก็ขึ้นระบบได้ ระบบจะใช้ทางสำรอง (ส่งไฟล์ผ่าน callable) อัตโนมัติ
ทำแล้วจะเปลี่ยนไปใช้ signed URL เองโดยไม่ต้องแก้โค้ด ซึ่งเบากว่าและไม่กิน quota ของ callable

หา service account ของ Functions ก่อน (Gen2 ใช้ compute default service account):

```bash
gcloud projects describe alpine-insight-1t3g1 --format='value(projectNumber)'
```

เอาเลขที่ได้มาแทน `<PROJECT_NUMBER>`:

```bash
gcloud iam service-accounts add-iam-policy-binding <PROJECT_NUMBER>-compute@developer.gserviceaccount.com --member="serviceAccount:<PROJECT_NUMBER>-compute@developer.gserviceaccount.com" --role="roles/iam.serviceAccountTokenCreator" --project=alpine-insight-1t3g1
```

ที่ดูแปลกคือ service account ให้สิทธิ์กับตัวเอง แต่ถูกแล้ว — การ sign URL คือการที่ตัวมันเอง
ขอ sign blob ในนามตัวเอง จึงต้องมีสิทธิ์บนตัวเอง

---

## P4 — ตั้ง CORS ที่ Storage bucket

ไม่ทำ แบบฟอร์ม A4 จะพิมพ์ออกมาโดยเว้นช่องสลิปไว้พร้อมข้อความอธิบาย ไม่ได้ล้มทั้งหน้า
แต่เจ้าหน้าที่จะต้องพิมพ์สลิปแยกเอง ซึ่งเป็นงานเพิ่มทุกใบ

สร้างไฟล์ `cors.json` (ที่ไหนก็ได้ ไม่ต้องเก็บใน repo):

```json
[{"origin":["https://phashara.github.io","http://localhost:3000"],"method":["GET"],"maxAgeSeconds":3600,"responseHeader":["Content-Type"]}]
```

แล้วสั่ง:

```bash
gcloud storage buckets update gs://alpine-insight-1t3g1.firebasestorage.app --cors-file=cors.json
```

ใส่ `localhost:3000` ไว้เพื่อให้ทดสอบหน้าพิมพ์บนเครื่องได้ ถ้าไม่ต้องการก็ตัดออก

---

## P1 — ยืนยันว่าอยู่บน Blaze

หลักฐานทางอ้อมบ่งชี้ว่าใช่อยู่แล้ว (Cloud Functions v2, named Firestore database และ
reCAPTCHA Enterprise key ล้วนเป็นสิ่งที่ Spark plan ทำไม่ได้) แต่ควรยืนยันด้วยตาที่
Console → Usage and billing และตั้ง **budget alert** ไว้ด้วย

ระบบนี้ออกแบบให้ใช้ทรัพยากรน้อย (ทุก callable จำกัด `maxInstances`, มี rate limit รายไอพี,
บีบรูปที่ฝั่ง client ก่อนส่ง) แต่ App Check คือด่านที่กันค่าใช้จ่ายจริง จึงควรทำ P2 ก่อน

---

## Deploy หลังบ้าน

ทำหลังจาก P2 แล้ว และก่อน merge:

```bash
firebase deploy --only firestore:rules,storage,functions --project alpine-insight-1t3g1
```

ตรวจว่า trigger ผูกกับ database ที่ถูกต้อง — ถ้าผูกพลาดไปที่ `(default)` มันจะ deploy ผ่านฉลุย
แล้วไม่ทำงานเลยโดยไม่มี error ให้เห็น:

```bash
gcloud functions describe syncPublicFundSummary --region=asia-southeast1 --project=alpine-insight-1t3g1 --format='value(eventTrigger.eventFilters)'
```

ต้องเห็น `ai-studio-fe3c4a48-112f-4eaf-a043-a8df974c73b0` ในผลลัพธ์

---

## ตั้งสิทธิ์เจ้าหน้าที่

หน้า `/donate/#admin` ต้องการ claim `donation_admin` หรือ `admin` และบัญชีต้อง verified email
ใช้ `setRoleClaims` ของ Codex ตามคู่มือที่ `docs/phase0-c1-operations.md`

---

## ตรวจว่าใช้งานได้จริง

1. เปิด `/donate/` กรอกแบบไม่ขอลดหย่อนภาษี แนบสลิป กดส่ง → ต้องเห็นใบขอบคุณพร้อมรหัสอ้างอิง
2. กดพิมพ์ใบขอบคุณ → ต้องได้หน้าเดียว อ่านออก
3. เปิด `/donate/#admin` ด้วยบัญชีเจ้าหน้าที่ → ต้องเห็นรายการที่เพิ่งส่ง
4. กดเปลี่ยนสถานะเป็นตรวจสอบแล้ว → ยอดกองทุนต้องขยับ และหน้าสาธารณะต้องเห็นยอดใหม่
5. กดพิมพ์แบบฟอร์ม → ต้องได้ A4 หน้าเดียวพร้อมรูปสลิป
6. ส่งซ้ำด้วยสลิปใบเดิม → ต้องถูกปฏิเสธ
7. เปิด `audit_logs` → ต้องเห็นรายการ `read_tax_details` จากข้อ 5

ข้อ 6 กับข้อ 7 คือสองข้อที่พิสูจน์ว่าของที่ออกแบบไว้ทำงานจริง ไม่ใช่แค่หน้าเว็บสวย
