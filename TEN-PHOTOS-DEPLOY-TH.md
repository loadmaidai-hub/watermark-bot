# Watermark Bot v1.3 — 10 images per Gallery
แพตช์เพิ่มความสามารถจาก Smart Batch v1.2 (ต้องติดตั้ง v1.2 ก่อน แต่ไม่ต้อง Deploy v1.2 แยก)
- ส่งพร้อมกัน 1–10 ภาพต่อชุด เลือก Reply ที่รูปในชุดเดิม พิมพ์คำสั่งเดิม
- 1 ภาพส่งแบบภาพปกติ; 2–10 ภาพส่งเป็น Flex Gallery เดียว จัดสองคอลัมน์ และปุ่ม ZIP
- รองรับทั้งลิงก์ภาพเดิมและ Gallery เดิม; ไม่แก้การตั้งค่า Netlify, Firebase, secrets, logo หรือ webhook
- ไม่เปิด Push; ไม่เปลี่ยนข้อจำกัด 5 message objects ของ native LINE delivery
- เกิน 10 ภาพให้แบ่งชุดก่อนส่ง ระบบไม่ประมวลผลแบบตัดทิ้งบางรูป
- กำหนดเวลา Reply/อายุรูปในคิวคงเดิม (10 นาทีสำหรับเลือกชุด; ต้องประมวลผลทัน reply token)
- รูปขนาดใหญ่มากหรือเครือข่ายช้าอาจไม่ทันเวลาตอบกลับ จึงต้องทดสอบ 10 ภาพจริงหลัง Deploy
- จำกัดไฟล์ ZIP รวม 100 MB และไฟล์ต่อภาพ 10 MB ตามข้อจำกัดเดิม; โทรศัพท์หน่วยความจำน้อยอาจต้องดาวน์โหลดทีละภาพ
- ยังไม่ทดสอบกับ LINE และ Netlify production จริง

## ติดตั้ง
อัปโหลด Watermark-10-Photos.zip ไปที่ Home Directory ของ Cloud Shell
    cd ~/watermark-bot
    unzip -n ~/Watermark-10-Photos.zip -d ~/watermark-bot
    bash install-ten-photos.sh

ผลทดสอบคาดหวัง 55 tests, 55 pass, 0 fail หาก Sharp ติดตั้งครบ
หากยังไม่ได้ push v1.2 ให้ stage ไฟล์ทั้งสองแพตช์พร้อมกัน โดยไม่ใช้ git add -A
    git add package.json functions/src/job-runner.cjs netlify/functions/line-webhook.mjs netlify/functions/process-job-background.mjs netlify/functions/watermark-gallery.mjs netlify/lib/cleanup.cjs
    git add netlify/lib/gallery.cjs netlify/lib/gallery-client.cjs netlify/lib/gallery-zip.cjs netlify/lib/smart-batch.cjs netlify/lib/smart-store.cjs tests/gallery.test.cjs tests/smart-batch.test.cjs tests/ten-photos.test.cjs install-gallery.sh install-smart-batch.sh install-ten-photos.sh GALLERY-DEPLOY-TH.md SMART-BATCH-DEPLOY-TH.md TEN-PHOTOS-DEPLOY-TH.md
    git status --short
    git diff --cached --stat
ตรวจสอบว่ามีเฉพาะโค้ด/เอกสาร ไม่รวม secrets, credentials หรือรูปภาพ ก่อน commit
    git commit -m "Support ten photos per smart watermark gallery"
    git push origin main
รอ Netlify Live แล้วทดสอบชุด 10 ภาพและอีกชุดหนึ่งแยกกัน Reply เลือกชุด 10 ภาพ ตรวจ Gallery และ ZIP
