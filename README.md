# Watermark Studio — LINE Watermark Engine v1.0

ต้นแบบทดสอบสำหรับแผนก Production เครือโรงพยาบาลกรุงเทพจังหวัดภูเก็ต ก่อนเชื่อม LINE Bot กลุ่ม "ขอเป็นข่าว"

## เปิดทดลองในเครื่อง
ไม่ต้องติดตั้ง npm dependencies หรือ Firebase
1. เปิด Terminal ในโฟลเดอร์นี้
2. รัน `npm start` (Node.js ที่ติดตั้งในเครื่อง)
3. เปิด http://127.0.0.1:8767 ใน Chrome หรือ Safari
   - หรือเปิด `Watermark-Studio.html` ที่รวมโค้ดไว้ในไฟล์เดียว (การเก็บข้อมูลบน file:// ขึ้นกับนโยบายเบราว์เซอร์; localhost แนะนำกว่า)

## เตรียมโลโก้
นำเข้าไฟล์ต้นฉบับทั้ง 6 พร้อมกันผ่านปุ่ม "นำเข้าไฟล์ลายน้ำ" โดยระบบจับคู่ชื่อต่อไปนี้:
- BPK.png → /bpk
- BSI.png → /bsi
- DBK.png → /dbk
- logo+3-01.webp → /bdms3h
- logo 4HOS(1).webp → /bdms4h
- cancer.webp → /cancer

ไฟล์โลโก้จริงไม่ได้รวมในแพ็กเกจเนื่องจากการรับไฟล์แนบลงเครื่องไม่สำเร็จ ไม่ใช้โลโก้จำลองแทน ให้เลือกไฟล์จริงจากเครื่อง หากชื่อไม่ตรงให้เลือก Preset แล้วอัปโหลดทีละไฟล์
ทั้ง PNG และ WebP ต้องมี alpha transparency ตามต้นฉบับ

## ทดลอง
- เลือกภาพต้นฉบับ JPG/PNG/WebP หรือ drag-and-drop
- สลับ Preset เพื่อดูตัวอย่าง
- Original / Watermarked เพื่อเปรียบเทียบ
- ปรับค่าและดาวน์โหลด JPEG 95%, PNG หรือ WebP 95% ที่ขนาดพิกเซลต้นฉบับ (โปรไฟล์สีและ EXIF ไม่รับประกันว่าจะถูกเก็บ)
- เพิ่ม Preset พร้อมโลโก้และคำสั่งใหม่ รวมถึงเปิด/ปิดและลบ Preset ใหม่
- ค่าตั้งและไฟล์โลโก้เก็บใน localStorage/IndexedDB ของเบราว์เซอร์ เครื่องและ origin นี้เท่านั้น
- รูปภาพที่ทดสอบอยู่เฉพาะในหน่วยความจำของเบราว์เซอร์ ไม่อัปโหลดขึ้นเว็บ

## มาตรฐาน
| Preset | Size | Opacity | H | V | Anchor |
|---|---:|---:|---:|---:|---|
| BPK | 91% | 100% | 0 | 1 | Bottom right |
| BSI | 91% | 100% | 0 | 1 | Bottom right |
| DBK | 91% | 100% | 0 | 1 | Bottom right |
| BDMS3H | 42% | 100% | 0 | 1 | Bottom center (locked) |
| BDMS4H | 42% | 100% | 0 | 1 | Bottom center (locked) |
| Cancer | 91% | 100% | 0 | 1 | Bottom right |

### การเทียบ Lightroom
Lightroom Size ไม่ใช่ความกว้างกรอบไฟล์ลายน้ำโดยตรง โปรไฟล์ตั้งต้นนี้ใช้ canvas width 107% ที่ค่า Size ที่อ้างอิง (91/42) โดยประมาณจากภาพตัวอย่าง:
renderedWidth = photoWidth × referenceWidth/100 × size/referenceSize
renderedHeight = renderedWidth × logoHeight/logoWidth
แนวตั้งยึดระยะขอบ 1% ของความสูง แนวนอนตาม anchor; สำหรับ BDMS3H และ BDMS4H บังคับ horizontal offset 0
ไม่มีการ trim alpha หรือยืดลายเส้น; กรอบโปร่งใสบางส่วนอาจอยู่นอกขอบภาพ และลายจุดอาจถูกตัดที่ขอบตามสเกล
จำเป็นต้องเทียบ export จาก Lightroom ด้วยภาพต้นฉบับเดียวกัน (แนวตั้ง แนวนอน และจัตุรัส) และปรับ Advanced → Canvas width at preset (%) หากไม่ตรง ไม่รับประกันความเหมือน Lightroom แบบ pixel-perfect จนกว่าจะทดสอบจริง

## Firebase Hosting (Phase 1)
Firebase Hosting เหมาะกับเว็บนี้ เพราะ JavaScript ประมวลผลบนเครื่องผู้ใช้และไม่ต้องใช้ backend
1. สร้าง project ที่ https://console.firebase.google.com/ (Spark plan ได้สำหรับ Hosting ภายในโควตา)
2. ติดตั้ง Firebase CLI: `npm install -g firebase-tools`
3. รัน `firebase login`
4. รัน `firebase deploy --only hosting --project <YOUR_FIREBASE_PROJECT_ID>` จากโฟลเดอร์นี้
5. เปิด URL Hosting ที่ CLI แจ้ง
หมายเหตุ: ยังไม่ได้สร้าง project หรือ deploy จริง การใช้งาน Firebase Hosting แบบสาธารณะไม่เท่ากับมีการยืนยันตัวตนหรือ shared admin; อย่า deploy โลโก้ภายในหรือข้อมูลผู้ป่วยสู่ public Hosting โดยไม่ได้รับอนุญาต ไฟล์ที่นำเข้าจะไม่ถูกแชร์ระหว่างผู้ใช้

## LINE Bot (Phase 2 — ยังไม่เปิดใช้งาน)
- Firebase Cloud Functions (HTTPS) + Node.js/Sharp; ใช้ geometry ใน engine.js ให้ตรงกับ browser
- Firestore: preset config และ group allowlist; Cloud Storage: watermark assets และผลลัพธ์ชั่วคราว (signed URL หมดอายุ)
- Firebase Auth และ Admin role สำหรับจัดการข้อมูลส่วนกลาง
- เช็ค webhook signature, group ID, quoted image ID และ idempotency
- LINE Reply API, HTTPS originalContentUrl (JPEG/PNG สูงสุด 10MB) และ previewImageUrl (สูงสุด 1MB); reply token ควรใช้ใน 1 นาที
- ควบคุมเวลาเก็บรูป, retention, จำกัดจำนวน instance, monitoring และ budget alerts
- ห้ามส่งภาพผู้ป่วย/ข้อมูลสุขภาพส่วนบุคคลขึ้น Cloud จนกว่าจะผ่านนโยบายโรงพยาบาล
- Cloud Functions และ Cloud Storage ต้องใช้ Firebase Blaze (มีโควตาฟรีบางส่วน แต่ต้องเปิด Cloud Billing และอาจเกิดค่าบริการ)
- ยังไม่มี webhook/token, Cloud Functions, Firestore หรือ Cloud Storage ที่ deploy แล้ว

## ทดสอบหน่วย
`npm test`
ทดสอบ preset ทั้ง 6, ตำแหน่งแนวตั้ง/แนวนอน/จัตุรัส, ความสัมพันธ์สเกล, opacity และชื่อไฟล์

## Typography (fixed)
ใช้ LINE Seed Sans TH ทั้งภาษาไทย อังกฤษ ตัวเลข และ UI controls เท่านั้น (Regular/Bold) กำหนด @font-face ไว้ใน index.html แล้ว ให้แตกไฟล์ฟอนต์ต้นฉบับและวาง Regular และ Bold รูปแบบ WOFF2 ลงใน public/fonts/ ตามชื่อใน README.txt ก่อน deploy; หากมีเฉพาะ TTF/OTF ให้ใช้ไฟล์ที่ถูกต้องและปรับ format ใน CSS ก่อน build. ไฟล์ ZIP ฟอนต์ที่แนบยังนำเข้ามาไม่สำเร็จ จึงยังไม่ได้ฝังไบนารีฟอนต์; หากไม่มีฟอนต์ติดตั้งไว้ เบราว์เซอร์อาจแสดงฟอนต์ทดแทนโดยอัตโนมัติ.

## LINE Batch Test
Open public/batch-demo.html on Hosting or LINE-Batch-Test.html in a browser.
Import the six logos once, select multiple photos, then type one command.
The demo returns all images in groups of five and represents Reply / Push delivery locally.
Photo queues, assets and optional imported font are in memory for this demo.
The tested pure workflow core and production integration requirements are in functions/.
No actual calls to LINE, Firebase, or GitHub have been made.

## Firebase backend prototype
Functions source entrypoint is functions/index.js. GitHub test workflow is .github/workflows/ci.yml. Deployment checklist (Thai): DEPLOYMENT-TH.md. 
Approval for Push delivery has been recorded from the user; default WM_ALLOW_PUSH=true. Production activation still requires the selected dedicated project, credentials configured securely, real logo assets, Webfont files, native Sharp verification, emulator and end-to-end test. 
Current test result: 21 pure/mock tests pass, 2 native Sharp tests skipped because npm Registry was unreachable; no Firebase deployment or LINE calls have been performed.
