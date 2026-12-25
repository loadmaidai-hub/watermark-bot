# Watermark Bot — Grouped Gallery (Netlify)

## พฤติกรรม
- 1 ภาพ: ส่งรูปปกติใน LINE เหมือนเดิม
- 2–5 ภาพ: ตอบ Flex Message หนึ่งการ์ด แสดงภาพตัวอย่างเป็นตาราง พร้อมเปิดภาพขนาดเต็ม
- ปุ่มดาวน์โหลดทั้งหมดเปิดหน้า HTTPS ของ Bot เพื่อสร้าง ZIP ในเบราว์เซอร์ ไม่สร้าง ZIP ซ้ำใน Cloud
- URL ทุกภาพและ Gallery ลงนามด้วย WM_IMAGE_SECRET อายุไม่เกิน 6 ชั่วโมง ผู้ที่ได้รับลิงก์สามารถเปิดได้ระหว่างที่ยังไม่หมดอายุ จึงไม่ส่งต่อข้อมูลที่ไม่ควรเผยแพร่
- การอนุญาตกลุ่ม ผู้ส่ง คิวงาน การตรวจสอบ webhook, Reply-only, ลายน้ำทั้งหก และข้อจำกัดสูงสุด 5 ภาพต่อชุดเหมือนเดิม
- LINE ไม่รองรับการส่งกลุ่มรูปแบบ Native จาก Messaging API; Flex เป็นการ์ดและเปิดภาพผ่านเบราว์เซอร์
- การดาวน์โหลด ZIP อาจต้องเปิด Safari/Chrome หาก LINE In-app browser ไม่รองรับการดาวน์โหลด Blob

## ติดตั้งจาก Cloud Shell
1. อัปโหลด ZIP ไปยัง Home ของ Cloud Shell
2. เข้า repo และตรวจสอบ git status; ควรไม่มีการแก้ไขที่ค้างอยู่
3. ใช้ unzip -n เพื่อไม่ให้ทับไฟล์เดิมที่ชื่อซ้ำ และติดตั้ง
   cd ~/watermark-bot
   unzip -n ~/Watermark-Grouped-Gallery.zip -d ~/watermark-bot
   bash install-gallery.sh
4. ตรวจผล npm run check:netlify และ npm test ก่อน commit โดยเฉพาะ 7 tests ใหม่; ไม่เพิ่ม npm dependency
5. git add เฉพาะไฟล์ที่เกี่ยวข้องกับ patch:
   git add package.json netlify/functions/process-job-background.mjs netlify/functions/watermark-gallery.mjs netlify/lib/gallery.cjs netlify/lib/gallery-client.cjs netlify/lib/gallery-zip.cjs tests/gallery.test.cjs install-gallery.sh GALLERY-DEPLOY-TH.md
   git commit -m "Add grouped LINE gallery and ZIP download"
   git push origin main
6. รอ Netlify Live, ทดสอบ 2 รูปและ 5 รูปในกลุ่มทดสอบ ตรวจภาพทั้งชุด ดาวน์โหลด ZIP และเปิดเทียบภาพ
7. ไม่ต้องเพิ่ม Secret / ไม่ต้องอัปโหลดลายน้ำใหม่ / ไม่ต้องแก้ Webhook URL
8. หาก ZIP เปิดไม่ได้ใน LINE ให้เปิดหน้า Gallery ใน Safari หรือ Chrome แล้วลองอีกครั้ง
9. หากมีข้อผิดพลาด ดู logs ของ process-job-background และ watermark-gallery ไม่เผยแพร่ token/secret หรือ URL ที่มีลายเซ็น

## ข้อจำกัดการตรวจสอบ
ทดสอบโค้ดและจำลองคิวใน Node.js ภายใน workspace; ยังต้องตรวจสอบการแสดงผลของ Flex จริงบน LINE และดาวน์โหลด ZIP บนอุปกรณ์จริงหลัง deploy. ไม่ควรส่งข้อมูลผู้ป่วยหรือรูปที่ไม่ได้รับอนุญาตเพื่อทดสอบ.
