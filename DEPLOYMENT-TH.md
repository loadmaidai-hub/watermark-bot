# Deploy แยกขั้น — LINE Watermark Bot 
## สถานะ
Backend prototype + browser demo + 21 pure/mock tests. ยังไม่ได้เชื่อมต่อ Firebase, GitHub หรือ LINE จริง และต้องทดสอบ Sharp, Emulator และ End-to-End ก่อน production
## 0. ความปลอดภัย
- ใช้ Firebase Project สำหรับ Bot เท่านั้น ห้าม deploy firestore.rules/storage.rules ไปยัง project ของแอปอื่น เพราะอาจเขียนทับกฎเดิม
- Repository เป็น Private; ห้าม commit LINE tokens, private keys, ภาพผู้ป่วย, ไฟล์ .env, ไฟล์จริงขององค์กรที่ไม่อนุญาต
- อย่าส่งรหัสผ่าน, Channel Secret, token หรือ service-account JSON ในแชต ให้ตั้งผ่าน Firebase CLI/Secret Manager
- Bot ทำงานเฉพาะ Group ID ที่กำหนด และไม่มีการโหลดภาพจนได้รับคำสั่ง
- ต้องได้รับอนุมัติจากฝ่าย IT ก่อนใช้ภาพจริงของโรงพยาบาลผ่าน Google Cloud/LINE
## 1. เตรียม GitHub 
ตั้ง GitHub Private repository สำหรับโปรเจกต์นี้ ให้ GitHub Actions รัน CI ที่ .github/workflows/ci.yml
```bash
git init -b main
git add .
git commit -m "Initial LINE watermark bot prototype"
git remote add origin <YOUR-PRIVATE-REPOSITORY-URL>
git push -u origin main
```
ถ้า repo มี history แล้ว ให้ clone ตามปกติและวางไฟล์ commit บน branch ใหม่ แทนการ force push/ทับ repo เดิม
โค้ด CI ไม่ทำ deployment อัตโนมัติ รอทดสอบและอนุมัติแยกก่อน
## 2. Firebase project เฉพาะระบบ
สร้าง Firestore, private Cloud Storage ใน region ที่เหมาะสม; เลือก region ของ Functions ให้สอดคล้องกับ database. ติดตั้ง Firebase CLI ผ่าน Terminal และ login ด้วยบัญชีของคุณ
```bash
npm install --prefix functions
npm test
npm run check --prefix functions
npx firebase-tools login
npx firebase-tools use --add
```
เลือก Blaze plan เพื่อใช้ Cloud Functions และ Cloud Storage; เปิด Budget Alerts และตั้ง maxInstances. ค่าใช้จ่ายอาจเกิดขึ้นจริงและ budget alerts ไม่ใช่ hard spending cap.
## 3. เตรียมทรัพยากร
- Cloud Storage: logos/bpk.png, logos/bsi.png, logos/dbk.png, logos/bdms3h.webp, logos/bdms4h.webp, logos/cancer.webp (ใช้ไฟล์จริงที่ตรวจ alpha แล้ว)
- Firestore: collection watermark_presets สำหรับปรับ preset ตามความจำเป็น. Built-in defaults อ่านจากโค้ด หากจะเพิ่ม preset: doc id btl เป็นต้น, assetPath: logos/btl.png, size/referenceSize:91, opacity:100, anchor:bottom-right, horizontal:0, vertical:1, referenceWidth:107 และ enabled:true.
- Webfont: ใส่ Regular และ Bold ของ LINE Seed Sans TH จาก ZIP ต้นฉบับใน public/fonts/ ตาม README. ฟอนต์ต้องถูกโหลดสำเร็จก่อนรับรองหน้าตาระบบ.
- ตั้ง lifecycle ให้ลบเฉพาะ prefix temporary-watermarks/ หลัง 1 วัน (ตัวอย่าง firebase.storage.lifecycle.json) โดยตรวจ policy ปัจจุบันก่อน merge; ตั้ง TTL field expireAt ของ watermark_jobs, watermark_queues, watermark_events เป็น Firestore TTL. Signed output URL มีอายุ 6 ชม. โดยค่าเริ่มต้น
- ตรวจ IAM ของ Cloud Functions service account: private bucket object read/write และ permission iam.serviceAccounts.signBlob เฉพาะที่จำเป็น; ทดสอบ signed URL.
## 4. LINE Messaging API / Secrets
เปิด Allow bot to join group chats, เปิด webhook. สร้าง Official Account เฉพาะ Bot; อย่าเชิญเข้า production จนทดสอบในกลุ่มทดสอบส่วนตัว
```bash
npx firebase-tools functions:secrets:set LINE_CHANNEL_SECRET
npx firebase-tools functions:secrets:set LINE_CHANNEL_ACCESS_TOKEN
npx firebase-tools functions:secrets:set LINE_ALLOWED_GROUP_ID
```
กรอกค่าจาก LINE Developers ใน prompt เท่านั้น ไม่พิมพ์ค่าจริงบน CLI command
หา Group ID ด้วย join webhook ในกลุ่มทดสอบ; ตัวเลือก WM_DISCOVERY_MODE=true เป็น setup mode ชั่วคราวสำหรับบันทึก groupId ของ join event เท่านั้น. ต้อง deploy ใหม่โดยปิด mode และตั้ง group ID ที่ได้รับอนุญาต ก่อนใช้งาน.
WM_ALLOW_PUSH=true ตามความต้องการของเจ้าของ ให้ส่งกลับครบแม้เกิน 5 ภาพ. ผู้ดูแลต้องติดตาม LINE OA message quota ตามจำนวนสมาชิก; Push อาจเกิดค่าใช้จ่าย. 
WM_STORAGE_BUCKET ระบุชื่อ bucket ที่แน่นอน; หากว่าง จะใช้ default bucket ใน Firebase project.
## 5. Local emulator และ deploy ทดสอบ
ทดสอบด้วย mock/fixtures ไม่ใช่ภาพผู้ป่วยจริง. ตั้งค่า secrets สำหรับ emulator ด้วย functions/.secret.local (ไฟล์นี้ต้องไม่ติด Git)
```bash
npx firebase-tools emulators:start --only functions,firestore,storage,hosting
```
หากทดสอบผ่านและอนุมัติ deploy แล้ว ให้ deploy เฉพาะ project เฉพาะระบบที่ตรวจสอบแล้ว:
```bash
npx firebase-tools deploy --only functions,firestore:rules,storage,hosting --project <DEDICATED-FIREBASE-PROJECT-ID>
```
copy URL ของ lineWebhook แล้วใส่ใน LINE Developers Console → Webhook URL → Verify
ข้อควรระวัง: Emulator ไม่จำลอง signed URL/IAM และการเข้าถึง LINE จริงให้ครบ ต้องทดสอบใน cloud project แยก
## 6. Acceptance test
- รูป 1, 5, 12 และ 50 ภาพ, สองคนส่งพร้อมกัน, พิมพ์คำสั่งผิด, กลุ่มอื่น, webhook redelivery, ภาพ EXIF หมุน, PNG/WebP, ภาพเกินขนาด, webhook สลับลำดับ
- สเกลต้องตรง Lightroom ด้วยรูปแนวนอน/แนวตั้ง/จัตุรัสและโลโก้จริง (ค่าปัจจุบันเป็น calibration estimate 107% ไม่ใช่ pixel-perfect)
- ตรวจชุด output JPEG <=10 MB และ preview <=1 MB, การส่งครบ/ส่งซ้ำ, ผลการหมดอายุ และค่าใช้จ่ายจริง
- ผู้ใช้ไม่ต้องเปิดหน้าเว็บ: ส่งภาพก่อน พิมพ์คำสั่ง 1 ครั้ง
- Queue จำกัด 50 ภาพต่อคำสั่งในรุ่นแรก (ปรับได้เมื่อ performance test ผ่าน) แม้ LINE รองรับแบ่ง 5 ต่อ request. Queue เก็บ message ID 10 นาที. ถ้าเกินให้ /cancel แล้วแบ่งชุด. ภาพเกิน 40MP จะถูกปฏิเสธเพื่อป้องกัน memory overload. ภาพ output อาจถูกปรับ quality หรือขนาดเมื่อเกิน limit ของ LINE.
- การส่งที่ไม่แน่ชัดจะล็อกคิวไว้ให้ admin ตรวจสอบ job activeAttempt/blockedJob ก่อน retry เพื่อไม่ส่งซ้ำ
## 7. ยังไม่รวมใน prototype
Admin Auth/CRUD online, การตรวจสิทธิ์องค์กร, operator recovery UI, auto-deploy, full cloud integration test และการทดสอบภาระงานจริง. อย่าใช้ production จนผ่าน acceptance test.
