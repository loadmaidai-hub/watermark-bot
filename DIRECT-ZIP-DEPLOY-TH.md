# Watermark Bot v1.4 — Direct ZIP
อัปเดตจาก v1.3 (10-photo Gallery) ที่ติดตั้งแล้ว
- ปุ่ม ดาวน์โหลดทั้งหมด (ZIP) จาก Gallery ใน LINE ชี้ไปยังไฟล์ ZIP โดยตรง
- ส่ง application/zip และ Content-Disposition: attachment ผ่าน Netlify streaming response
- ใช้ลิงก์ลงนามและหมดอายุเดิม ไม่เพิ่ม key, role, storage, push, webhook หรือ dependency
- คงภาพลายน้ำคุณภาพเดิม 2–10 ภาพ ไม่ซิปภาพ preview
- ระบบไม่เก็บ ZIP เพิ่มใน Blob; สร้างตอนผู้ใช้ดาวน์โหลด
- LINE เปิด URI ด้วย browser; อาจมีการยืนยัน/เลือกบันทึกไฟล์ตามรุ่นของ LINE และระบบปฏิบัติการ (iOS/Android/Desktop)
- Limit: Netlify streaming response สูงสุด 20 MB; ใช้เพดาน ZIP 19 MB เพื่อความปลอดภัย หากเกิน ระบบ redirect ไปหน้าดาวน์โหลดเดิมเพื่อให้ดาวน์โหลด ZIP เต็มชุดได้โดยไม่ลดคุณภาพ
- ข้อความ Gallery เก่าจะยังเปิดหน้าเดิม เพราะ URL ที่ LINE ส่งไปแล้วแก้ไขไม่ได้; ต้องส่งชุดภาพใหม่เพื่อทดสอบ
- ยังไม่ทดสอบ Netlify/LINE production จริง

## ติดตั้ง
อัปโหลด Watermark-Direct-ZIP.zip ไปที่ Home Directory ของ Cloud Shell
    cd ~/watermark-bot
    unzip -n ~/Watermark-Direct-ZIP.zip -d ~/watermark-bot
    bash install-direct-zip.sh

ควรได้ 63 tests, 63 pass, 0 fail ถ้ามี Sharp ครบ
ถ้า v1.3 ยังไม่ได้ commit ให้รวมเฉพาะไฟล์แพตช์ที่เกี่ยวข้องด้วย
    git add netlify/functions/watermark-zip.mjs netlify/lib/direct-zip.cjs netlify/lib/gallery.cjs tests/ten-photos.test.cjs tests/direct-zip.test.cjs package.json install-direct-zip.sh DIRECT-ZIP-DEPLOY-TH.md
    git status --short
    git diff --cached --stat
ตรวจว่า stage เฉพาะไฟล์โค้ดและเอกสาร ไม่รวม secrets หรือไฟล์ภาพ
    git commit -m "Download signed ZIP directly from LINE gallery"
    git push origin main
รอ Netlify Live และส่งชุดภาพทดสอบใหม่ 10 ภาพขนาดรวมไม่เกิน 19 MB หลังใส่ลายน้ำ
กดปุ่มจาก LINE หนึ่งครั้ง; เครื่องควรดาวน์โหลดไฟล์หรือขอให้ยืนยันบันทึกไฟล์
ทดสอบเปิด ZIP ตรวจว่ามีครบทุกภาพ และทดสอบชุดเกิน 19 MB เพื่อยืนยันทางสำรอง
