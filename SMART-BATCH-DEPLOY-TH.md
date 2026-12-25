# Watermark Bot v1.2 — Reply to Photo Set + Grouped Gallery

แพตช์สะสม มี Gallery v1.1 และ Smart Batch Selection ในชุดเดียว ไม่ต้อง Deploy v1.1 แยกก่อน หากติดตั้ง v1.1 ไปแล้วก็ใช้แพตช์นี้ได้

## การใช้งาน
1. ส่งภาพข่าวแต่ละเรื่องเป็นชุดเดียวใน LINE (เลือกรูปพร้อมกัน)
2. สมาชิกในกลุ่มที่อนุญาตกด Reply ที่รูปใดรูปหนึ่งในชุดนั้น แล้วพิมพ์ /bpk, /bsi, /dbk, /bdms3h, /bdms4h หรือ /cancer
3. ระบบเลือกเฉพาะชุดเดียวจาก quotedMessageId และ imageSet.id โดยไม่เดาจากข้อความเนื้อข่าว
4. ส่ง 1 รูปเป็นภาพปกติ; 2–5 รูปเป็น Flex Gallery มีปุ่มเปิดไฟล์เต็มและ ZIP
5. หากไม่ Reply ระบบจะยอมรับคำสั่งตรง ๆ เฉพาะรูป/ชุดเดียวที่ค้างในคิวของผู้สั่ง หากหลายชุดให้ Reply เพื่อเลือก
6. หากคนอื่นกำลังประมวลผลคิวของผู้ส่งคนเดียวกัน ให้รอผลแล้ว Reply ชุดถัดไปอีกครั้ง ภาพใหม่ยังรับเข้าคิวได้
7. เฉพาะกลุ่มที่อนุญาตเดิมเท่านั้น ทุกสมาชิกในกลุ่มนั้นสามารถ Reply ภาพของสมาชิกคนอื่นได้ ยังไม่มี allowlist รายบุคคล
8. รูปที่เข้าคิวก่อนอัปเดตอาจไม่มีดัชนีสำหรับ Reply; ให้ส่งภาพทดสอบใหม่หลัง Deploy การเลือกภาพต้องทำภายใน 10 นาทีหลังส่ง (ค่าเดิม) และชุดที่ส่งสำเร็จแล้วจะไม่ทำซ้ำโดยไม่ตั้งใจ
9. /cancel ล้างเฉพาะคิวของผู้พิมพ์ ไม่ล้างคิวสมาชิกอื่น
10. ชุดภาพที่ LINE ไม่ส่ง metadata จำนวน/ลำดับครบจะไม่ประมวลผลแบบเดา; ให้ส่งใหม่เป็นชุดครบถ้วน ส่งไม่เกิน 5 ภาพต่อชุด

## ติดตั้ง
อัปโหลด Watermark-Smart-Batch.zip ไปที่ Home Directory ของ Cloud Shell จากนั้น
    cd ~/watermark-bot
    git pull --ff-only
    unzip -n ~/Watermark-Smart-Batch.zip -d ~/watermark-bot
    bash install-smart-batch.sh

ตรวจการทดสอบแล้ว stage เฉพาะไฟล์ดังนี้:
    git add package.json functions/src/job-runner.cjs netlify/functions/line-webhook.mjs netlify/functions/process-job-background.mjs netlify/functions/watermark-gallery.mjs netlify/lib/cleanup.cjs
    git add netlify/lib/gallery.cjs netlify/lib/gallery-client.cjs netlify/lib/gallery-zip.cjs netlify/lib/smart-batch.cjs netlify/lib/smart-store.cjs tests/gallery.test.cjs tests/smart-batch.test.cjs install-gallery.sh install-smart-batch.sh GALLERY-DEPLOY-TH.md SMART-BATCH-DEPLOY-TH.md
    git commit -m "Add smart photo set reply and grouped gallery"
    git push origin main

ไม่ต้องเปลี่ยน netlify.toml / เพิ่ม Environment Variables / เพิ่ม Firebase role / upload โลโก้ใหม่ / เปลี่ยน Webhook. เพิ่ม Firestore collection watermark_image_index สำหรับ metadata ดัชนีรูปเท่านั้น และ cleanup จะลบรายการหมดอายุด้วย ordinary Spark operations. ระบบยังจำกัด 5 ภาพต่อชุดใน Reply-only mode และไม่ได้เปิด Push.

## ทดสอบจริง
- ใช้กลุ่มทดสอบที่ได้รับอนุญาต ส่งข่าว A (2 ภาพ) และ B (3 ภาพ) โดยคนเดียว
- Reply ที่ภาพ A /bpk; ควรได้ Gallery A เท่านั้น
- รอผลแล้ว Reply ภาพ B /dbk; ควรได้ Gallery B เท่านั้น
- ทดสอบสมาชิกอีกคนเป็นผู้ Reply ภาพของผู้ส่งในกลุ่มเดียวกัน
- ทดสอบพิมพ์คำสั่งไม่ Reply ขณะมีหลายชุด (ระบบต้องให้เลือก)
- ทดสอบ ZIP และการแสดง Flex บนโทรศัพท์จริง
- อย่าใช้รูปผู้ป่วยหรือรูปที่ไม่ได้รับอนุญาตในการทดสอบ/ใช้งาน Cloud

## ข้อจำกัด
แพตช์ทดสอบใน Node.js และ Firestore transaction จำลอง ต้องทดสอบ metadata ที่ LINE ส่งจริงและ Cloud runtime หลัง deploy. ลิงก์ภาพ/ZIP ลงนามและหมดอายุไม่เกิน 6 ชั่วโมง ผู้ที่ถือ URL สามารถเปิดได้ในช่วงอายุลิงก์ อย่าเผยแพร่ลิงก์.
