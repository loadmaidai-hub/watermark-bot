# Watermark Bot v1.7 — Unlimited Reply

อัปเกรดจาก Compact Gallery v1.6 โดยไม่เปลี่ยน secrets, กลุ่มที่อนุญาต, presets, โลโก้, จำนวนภาพสูงสุด 10 ภาพ, Push, รูปแบบ Gallery หรือ Direct ZIP

## ติดตั้งบน Cloud Shell
อัปโหลด Watermark-Unlimited-Reply.zip ไปที่ Home ของ Cloud Shell แล้วรัน
```bash
cd ~/watermark-bot
unzip -n ~/Watermark-Unlimited-Reply.zip -d ~/watermark-bot
bash install-unlimited-reply.sh
```
สคริปต์ตรวจสอบ patch ก่อนแก้ไฟล์ หากโค้ดไม่ตรง จะหยุด ไม่ทับโค้ดที่แก้เอง
รัน check:netlify และ npm test อัตโนมัติ คาดว่า 78 tests ผ่านเมื่อติดตั้ง dependency ครบ (เครื่องทดสอบของผู้จัดทำไม่มี Sharp จึงข้าม 2 tests)
หาก fail ห้าม commit หรือ push จนกว่าจะตรวจสอบ

## ตรวจสอบและเผยแพร่
```bash
git add netlify/lib/smart-store.cjs netlify/lib/smart-batch.cjs \
  netlify/functions/process-job-background.mjs netlify/lib/fast-pipeline.cjs \
  functions/src/job-runner.cjs tests/smart-batch.test.cjs tests/fast-gallery.test.cjs \
  install-unlimited-reply.sh unlimited-reply-v17.patch UNLIMITED-REPLY-DEPLOY-TH.md
git diff --cached --stat
git status --short
git commit -m "Enable archived image replies and reusable watermark presets"
git push
```
รอ Netlify deploy เป็น Live แล้วตรวจสอบ Verify ใน LINE Developers

## วิธีทดสอบจริง
1. ส่ง 10 รูปใหม่พร้อมกันในกลุ่มที่อนุญาต
2. Reply ที่รูปต้นฉบับหนึ่งรูปด้วย /bpk — ต้องได้ Gallery ชุดเดียวครบ 10 รูป
3. รอให้เสร็จ แล้ว Reply รูปต้นฉบับชุดเดิมด้วย /dbk — ต้องได้ภาพที่ใช้ลายน้ำใหม่ โดยไม่ทับลายน้ำเดิม
4. รอเกิน 10 นาที (หรือทดสอบข้ามวัน) ลอง Reply รูปต้นฉบับชุดเดิมด้วย /bsi — ต้องดึงชุดเดิม หาก LINE ยังเก็บต้นฉบับ
5. ส่งภาพอีกชุด แล้ว Reply รูปชุดแรก — ต้องไม่ปนกัน
6. ลองกดดาวน์โหลด ZIP ตรวจภาพครบและลายน้ำถูกต้อง

## ข้อจำกัด
- ไม่มีเวลาหมดอายุในดัชนี Firestore สำหรับรูปที่บอทได้รับหลังอัปเกรด รูปเก่าที่ดัชนีหายแล้วไม่สามารถกู้คืน ต้องส่งใหม่ครั้งเดียว
- Reply ที่รูปต้นฉบับ ไม่ใช่ข้อความเนื้อข่าวหรือ Gallery ของบอท
- ไม่เก็บต้นฉบับถาวร: ดึงภาพจาก LINE ใหม่ทุกครั้ง LINE อาจลบเนื้อหาภาพภายหลังโดยไม่กำหนดระยะเวลาที่รับประกัน หาก LINE ตอบ 404/410 บอทจะแจ้งให้ส่งภาพชุดใหม่
- คำสั่งที่ไม่ได้ Reply ยังคงใช้คิว 10 นาทีและเลือกได้เพียงกรณีมีชุดเดียว /cancel ล้างเฉพาะคิวล่าสุด ไม่ลบดัชนีสำหรับ Reply โดยตรง
- ลิงก์ผลลัพธ์/ZIP ยังคงมีอายุเดิม 6 ชั่วโมง ระยะเวลาตอบกลับ LINE และขนาด ZIP ไม่เปลี่ยน
- ดัชนี metadata เพิ่มขึ้นตามจำนวนภาพ ใช้ Firestore เพิ่มขึ้น ควรติดตาม storage/read/write quota; เก็บเฉพาะข้อมูลอ้างอิงชุดภาพ ไม่เก็บเนื้อข่าว รูปต้นฉบับ หรือชื่อผู้ส่ง
- ไม่มีการ deploy จริงให้โดยอัตโนมัติ ต้องทดสอบบน Netlify/LINE จริงหลัง push
