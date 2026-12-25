# Watermark Bot v1.8 — Fast Render

แก้คอขวดเวลาประมวลผลจาก MozJPEG ซึ่งเน้นการบีบอัด เปลี่ยนเป็น JPEG encoder แบบเร็ว โดยใช้ quality 95, ตาราง quantisation 3 เช่นเดิม และการ optimize Huffman coding ไม่เปลี่ยนมิติภาพ ลายน้ำ ตำแหน่ง opacity หรือ preset; หากไฟล์เกิน 10 MB ยังมีขั้นตอนลด quality ตามลำดับ 90/82/72 และลดมิติเป็นทางเลือกสุดท้ายเหมือนเดิม โดยเข้ารหัสใหม่จากภาพที่ composited แล้ว ไม่บีบ JPEG 95 ซ้ำสำหรับ fallback quality
ผลลัพธ์ JPEG อาจมีขนาดไฟล์ต่างจากเดิม และไม่เหมือนเดิมในระดับไบต์; ZIP ที่ใหญ่เกินขีดจำกัดยังใช้หน้า fallback เดิม ไม่ลดคุณภาพเพื่อบังคับขนาด ZIP

## ติดตั้ง
อัปโหลด Watermark-Fast-Render.zip ไปที่ Home ของ Cloud Shell แล้วรัน
```bash
cd ~/watermark-bot
unzip -n ~/Watermark-Fast-Render.zip -d ~/watermark-bot
bash install-fast-render.sh
```
คาดหวัง tests 81, pass 81, fail 0, skipped 0 เมื่อ Sharp ทำงานได้
หาก fail ให้หยุดก่อน commit

## Commit เมื่อทดสอบผ่าน
```bash
git add functions/src/watermark.cjs tests/sharp.test.cjs \
  install-fast-render.sh fast-render-v18.patch FAST-RENDER-DEPLOY-TH.md
git diff --cached --stat
git status --short
git commit -m "Watermark Bot v1.8 Fast Render"
git push
```
รอ Netlify Live แล้วทดสอบ Reply รูปชุดเดิม 10 ภาพด้วย /dbk และตรวจ Gallery, ZIP, ความคมชัด
ดู Log process-job-background: เปรียบเทียบ renderMs, elapsedMs, status, delivered, processed
เป้าหมายคือประมวลผลและส่ง Gallery ครบ 10 ภาพในเวลาที่ LINE Reply ยังใช้ได้
ข้อจำกัด: เวลาตอบกลับยังขึ้นอยู่กับขนาดภาพ เครือข่าย และสมรรถนะ Netlify ไม่รับประกันว่าจะส่งได้ทุกชุดภายใน 1 นาที ไม่เปิด Push หรือเปลี่ยน token budget
