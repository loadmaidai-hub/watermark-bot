# Watermark Bot v1.6 — Compact Gallery
ใช้หลังติดตั้ง Fast Gallery v1.5 แล้ว
- ย่อ Flex bubble จาก giga เป็น kilo ลด padding และพาดหัวให้เหลือ preset + จำนวนภาพ
- จัด thumbnail แบบ mosaic ตามจำนวน 2–10 ภาพ สูงสุด 3 แถว; 10 ภาพใช้ 3+3+4
- thumbnail แบบ square cover อาจครอปขอบ/ลายน้ำใน preview แต่ไม่เปลี่ยนไฟล์เต็มหรือลายน้ำที่บันทึก
- แตะ thumbnail เพื่อดูภาพเต็ม และปุ่มดาวน์โหลด ZIP ชี้ไฟล์ตรงเหมือน v1.4–1.5
- ไม่แก้การประมวลผล, preset, secrets, Firestore, Netlify config หรือ Push
- ZIP ไม่เกิน 19 MB ดาวน์โหลดโดยตรง; เกินให้ใช้หน้าสำรอง
- การเลือกโฟลเดอร์บันทึกเป็นฟังก์ชันของอุปกรณ์/เบราว์เซอร์ LINE URI action ไม่สามารถสั่ง OS Save As ได้เอง
- iPhone Safari: Settings > Apps > Safari > Downloads > Other เลือกโฟลเดอร์เริ่มต้น (หรือ On My iPhone); ย้ายไฟล์ภายหลังใน Files
- Chrome Desktop: chrome://settings/downloads เปิด Ask where to save each file before downloading
- การ์ดที่ส่งไปก่อนหน้านี้จะไม่เปลี่ยนรูปแบบ; ต้องส่งภาพชุดใหม่หลัง Deploy
- ยังไม่ทดสอบการแสดงผลบน LINE จริง ขนาดอาจต่างตามหน้าจอหรือเวอร์ชัน LINE

## ติดตั้ง
อัปโหลด Watermark-Compact-Gallery.zip เข้า Home Directory ของ Cloud Shell
    cd ~/watermark-bot
    unzip -n ~/Watermark-Compact-Gallery.zip -d ~/watermark-bot
    bash install-compact-gallery.sh

คาดหวัง 72 tests / 72 pass / 0 fail หาก Sharp ครบ
    git add netlify/lib/gallery.cjs tests/gallery.test.cjs tests/compact-gallery.test.cjs package.json install-compact-gallery.sh COMPACT-GALLERY-DEPLOY-TH.md
    git status --short
    git diff --cached --stat
ตรวจว่า Stage เฉพาะโค้ดและเอกสาร ไม่มี credentials หรือรูปภาพ
    git commit -m "Use compact photo mosaic for LINE gallery"
    git push origin main
รอ Netlify Live; ส่งภาพ 10 ภาพใหม่แล้ว Reply /bsi ตรวจการ์ดและดาวน์โหลด ZIP ครบทั้งชุด
