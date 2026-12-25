# Watermark Bot v1.5 — Fast Gallery
ใช้หลังติดตั้ง Direct ZIP v1.4 แล้ว
- สอง image workers ต่อ job ให้ดาวน์โหลดและบันทึกไฟล์ซ้อนกัน โดยประมวลผล Sharp ทีละภาพเพื่อคุมหน่วยความจำ
- เก็บลำดับภาพเดิม เลือกเฉพาะ image set ที่ Reply ส่ง Flex เดียวครบ 10 ภาพ ไม่ส่งบางส่วนหรือเปิด Push
- ใช้ logo lookup ร่วมกัน ไม่ลดความละเอียด/คุณภาพ ไม่แก้ preset, secrets, Firestore permissions, Netlify settings หรือ Direct ZIP
- ขยายเวลาเริ่มภาพจาก 33 วินาทีเป็น 41 วินาที เริ่ม render ก่อน 44 วินาที เริ่ม save ก่อน 47 วินาที และใช้ reply token ก่อนประมาณ 52 วินาที
- LINE ระบุควรใช้ reply token ภายใน 1 นาทีและใช้เร็วที่สุด ไม่รับประกันเวลาจริง จึงยังต้องทดสอบกับ 10 ภาพบน Cloud
- ถ้าล้มเหลว ไม่ปิดคิวเป็นส่งสำเร็จ; ให้ Reply อีกครั้งในอายุภาพเดิม 10 นาที หรือส่งชุดใหม่
- Logs เฉพาะ stage, ประเภทความผิดพลาดแบบคงที่, เวลา, จำนวนภาพเท่านั้น ไม่บันทึก token, image ID, URL หรือข้อความ raw exception
- ZIP ไม่เกิน 19 MB ยังคงโหลดตรง; เกินใช้หน้าสำรองแบบเดิม
- Local test มี 69 รายการ; 67 ผ่าน 2 Sharp ข้ามในเครื่องนี้ ต้องทดสอบ Sharp ที่ Cloud Shell

## ติดตั้ง
อัปโหลด Watermark-Fast-Gallery.zip ไปที่ Home Directory ของ Cloud Shell
    cd ~/watermark-bot
    unzip -n ~/Watermark-Fast-Gallery.zip -d ~/watermark-bot
    bash install-fast-gallery.sh

คาดหวัง 69 tests, 69 pass, 0 fail
    git add functions/src/job-runner.cjs netlify/functions/process-job-background.mjs netlify/lib/fast-pipeline.cjs tests/fast-gallery.test.cjs package.json install-fast-gallery.sh FAST-GALLERY-DEPLOY-TH.md
    git status --short
    git diff --cached --stat
ตรวจว่า stage เฉพาะไฟล์โค้ด/เอกสาร ไม่มีไฟล์ credentials หรือภาพ
    git commit -m "Speed up gallery processing with bounded I/O pipeline"
    git push origin main
รอ Netlify Live; ส่งภาพทดสอบใหม่ 10 ภาพ แล้ว Reply /bsi และดู Gallery/ZIP
ดู Function logs ของ process-job-background หลังทดสอบ ควรเห็น Watermark batch status=done delivered=10 และ elapsedMs
ถ้าล้มเหลว ส่งข้อความ Watermark processing stage=... category=... และ Watermark batch status=... รวมถึง Duration/Memory Usage ให้ผู้ดูแล
