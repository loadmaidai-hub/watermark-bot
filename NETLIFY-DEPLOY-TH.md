# Watermark Bot – Netlify Free (Pilot)
ใช้ Firebase Hosting และ LINE Seed Sans TH เดิมทั้งหมด ไม่ deploy Firebase Functions และไม่เปิด Cloud Storage for Firebase หรือ Billing. Backend ใหม่ใช้ Netlify Functions, Sharp, Firestore Spark และ Netlify Blobs.

## A. ติดตั้งแพตช์ใน GitHub clone ล่าสุด
1. อัปโหลด ZIP นี้เข้า Cloud Shell home directory ผ่านเมนู Upload file
2. ตรวจสอบว่าคุณอยู่ใน repository watermark-bot และไม่มีการแก้ไขซึ่งยังไม่ได้ commit
3. แตก ZIP ที่ root ของ repository (ไม่ overwrite ไฟล์เดิม)
4. ติดตั้ง dependencies และทดสอบ:
    cd ~/watermark-bot
    bash install-netlify.sh
    npm install --prefix functions --no-audit --no-fund
    npm test
5. ตรวจ git status และ commit เฉพาะรายการใหม่ โดยไม่ commit secrets, node_modules หรือ cache:
    git add netlify netlify.toml netlify-public tests/netlify.test.cjs install-netlify.sh NETLIFY-DEPLOY-TH.md package.json package-lock.json
    git commit -m "Add Netlify Free LINE bot backend"
    git push origin main

ไฟล์ Web UI ใน public/ ไม่ถูกแก้ไข. หาก GitHub มี commit ใหม่หรือเกิด conflict ให้รวมอย่างระมัดระวัง ไม่ force push. Build ใช้ Node 22; Cloud Shell รุ่นอื่นอาจแสดง engine warning.

## B. สมัครและสร้าง Netlify site
- เข้า https://app.netlify.com/ ด้วย GitHub; เลือก Free เท่านั้น; ไม่เพิ่มบัตรหรืออัปเกรด
- Import existing project / GitHub แล้วเลือก repository loadmaidai-hub/watermark-bot, branch main
- ใช้ netlify.toml (base = root, build = npm run check:netlify, publish = netlify-public, functions = netlify/functions)
- ไม่ต้องสร้าง static site ซ้ำบน Firebase; Netlify เป็น API service แยก
- ใช้ URL https://<ชื่อ-site>.netlify.app ที่ Netlify กำหนดจริง
- ตรวจ Function deploy logs ว่า function names: line-webhook, process-job-background, watermark-image, watermark-cleanup. ตรวจสอบ Sharp native module บน Linux จริงก่อนใช้งาน

Free 300 credits/month มี hard limit; production deploy แต่ละครั้งใช้เครดิต, compute และ bandwidth ใช้เครดิตด้วย. หมดโควตา = หยุดทำงานจนรอบใหม่ ไม่อัปเกรดอัตโนมัติ. ดู Usage & Billing. ไม่รับประกัน uptime หรือฟรีตลอดไป.

## C. Firestore Spark
- Firebase Console > project watermark-bot-a13a7 > Firestore Database > Create database > Standard, Production mode. เลือกภูมิภาคที่ IT อนุมัติ; ไม่เปิด Billing
- deploy rules เฉพาะ Firestore:
    firebase deploy --only firestore:rules --project watermark-bot-a13a7
- ใช้ service account เฉพาะระบบ watermark-bot (role roles/datastore.user หรือสิทธิ์ที่ IT อนุมัติเท่าที่จำเป็น; key JSON ต้องได้รับอนุมัติ)
- เก็บ credential นอก Git repository; ใส่ JSON ใน Netlify Environment Variables เท่านั้น. อย่าพิมพ์ private key / LINE token / secret ในแชตหรือ screenshot
- หาก organization policy ไม่อนุญาต service account key ให้หยุดและหารือ IT เรื่อง credential ที่อนุญาต ห้ามหลบ policy
- ไม่เปิด Firestore TTL เพราะไม่มี quota ฟรี; watermark-cleanup scheduled function ทำการลบเอกสารหมดอายุอย่างจำกัดชั่วโมงละครั้ง. หาก project ถูก pause หรือ cleanup ค้าง ให้ admin ตรวจสอบ

## D. Netlify Environment Variables (server-side)
ตั้งที่ Project configuration > Environment variables. ให้เป็น Functions scope หาก UI รองรับ แล้ว redeploy หลังตั้งค่า. ไม่มีค่าจริงในแพตช์นี้.
| Variable | Value |
| --- | --- |
| FIREBASE_PROJECT_ID | watermark-bot-a13a7 |
| FIREBASE_SERVICE_ACCOUNT_JSON | JSON ของ dedicated service account ทั้งฉบับ (secret) |
| WM_PUBLIC_BASE_URL | https://<ชื่อ-site>.netlify.app ไม่มี path/query |
| LINE_CHANNEL_SECRET | จาก LINE Developers (secret) |
| LINE_CHANNEL_ACCESS_TOKEN | จาก LINE Developers (secret) |
| LINE_ALLOWED_GROUP_ID | Group ID ที่อนุญาต (รูปแบบ C + 32 hex) |
| WM_INTERNAL_SECRET | ค่าสุ่มยาวอย่างน้อย 32 ตัวอักษร (secret; สร้างด้วย openssl rand -hex 32) |
| WM_IMAGE_SECRET | ค่าสุ่มแยกต่างหากยาวอย่างน้อย 32 ตัวอักษร (secret) |
| WM_DISCOVERY_MODE | true เฉพาะตอนค้นหา Group ID; false ก่อนเริ่มทดสอบ |

โหมดนี้ปิด Push ในโค้ดโดยเจตนา ไม่มี Firebase billing. การเปลี่ยนค่า env ต้อง redeploy. ห้ามใช้ LINE Channel Secret/Token เดียวกับ OA อื่น.

## E. เตรียมโลโก้ใน private Netlify Blobs
ใช้โลโก้ PNG/WebP โปร่งใสจริงที่ได้รับอนุญาตเท่านั้น. ไฟล์เหล่านี้ไม่ได้รวมในแพตช์.
Store: watermark-assets. Keys:
- logos/bpk.png
- logos/bsi.png
- logos/dbk.png
- logos/bdms3h.webp
- logos/bdms4h.webp
- logos/cancer.webp

ตัวอย่างการใช้ Netlify CLI (จากเครื่องที่มีไฟล์จริงและได้รับอนุมัติ):
    npx netlify-cli link --id <Netlify-project-ID>
    npx netlify-cli blobs:set watermark-assets logos/bpk.png --input /path/to/bpk.png
    npx netlify-cli blobs:set watermark-assets logos/bsi.png --input /path/to/bsi.png
    npx netlify-cli blobs:set watermark-assets logos/dbk.png --input /path/to/dbk.png
    npx netlify-cli blobs:set watermark-assets logos/bdms3h.webp --input /path/to/bdms3h.webp
    npx netlify-cli blobs:set watermark-assets logos/bdms4h.webp --input /path/to/bdms4h.webp
    npx netlify-cli blobs:set watermark-assets logos/cancer.webp --input /path/to/cancer.webp
    npx netlify-cli blobs:list watermark-assets

ใช้ Netlify CLI auth อย่างปลอดภัย โดยไม่ส่ง auth token ในแชต. ห้าม commit รูป/โลโก้จริงลง public repository. หากชื่อ/format ไม่ตรง ให้เตรียมไฟล์ให้ตรงก่อนอัปโหลด ไม่เปลี่ยนนามสกุลอย่างเดียว.

## F. LINE Developers / กลุ่มทดสอบ
- สร้าง LINE Official Account เฉพาะระบบ และเปิด Messaging API
- อนุญาต bot join group chats. ตั้ง Webhook URL ไปที่
    https://<ชื่อ-site>.netlify.app/.netlify/functions/line-webhook
- ตั้ง channel secret และ token ใน Netlify ก่อน Verify; Verify ส่ง signed empty events และต้องตอบ 200
- เปิด Use webhook
- ถ้ายังไม่ทราบ Group ID: เปิด WM_DISCOVERY_MODE=true ชั่วคราว, redeploy, เชิญ bot เข้ากลุ่มทดสอบที่ไม่มีข้อมูลจริง; ดูเฉพาะ group ID จาก function logs
- ตั้ง LINE_ALLOWED_GROUP_ID, ปิด WM_DISCOVERY_MODE=false แล้ว redeploy. กลุ่มอื่นไม่มีสิทธิ์
- ส่งภาพทดสอบ 1 ภาพ /bpk, ทดสอบ 5 ภาพ, ทดสอบ preset ทั้ง 6 และสองคนพร้อมกัน, /cancel, /help, กลุ่มอื่น, webhook redelivery, รูป EXIF หมุน, รูปใหญ่

## G. ข้อจำกัดของโหมดฟรี
- ตอบด้วย Reply Message เท่านั้น สูงสุด 5 ภาพต่อชุด. ส่งทีละ 1–5 ภาพ; หากส่งชุดใหญ่โดยไม่ตั้งใจ ให้ /cancel แล้วส่งใหม่เป็นชุดเล็ก. ไม่มี Push อัตโนมัติ; ต้องเปลี่ยนวิธีส่งหากต้องการ 50 ภาพต่อคำสั่ง
- Reply token มีอายุใช้งานสั้น (ควรตอบในหนึ่งนาทีและไม่รับประกันเวลา). ตัดเวลาเตรียมภาพก่อน 45 วินาที; ถ้าไม่ทันต้องส่งคำสั่งใหม่หลัง job ปล่อยคิว. ไม่รับประกันภาระงานภาพขนาดใหญ่
- ไฟล์ผลลัพธ์ถูกเก็บใน private watermark-results; signed HTTPS links อายุ 6 ชั่วโมง, ไม่ใช่ URL สาธารณะถาวร; cleanup ลบหลังหมดอายุเป็นรอบ. LINE อาจเก็บสำเนาภาพที่ส่งแล้วแยกต่างหาก
- ไม่มีการโหลดรูปต้นฉบับจนได้รับคำสั่ง. จำกัด group/sender, ตรวจ signature, dedup webhook และ job transaction; หากผลส่งไม่แน่ชัดจะล็อกคิวเพื่อ admin review ไม่พยายาม resend อัตโนมัติ
- Netlify Free มีเครดิตจำกัด ไม่มี SLA; background function, streaming image response, blob storage, Firestore service account และ native Sharp ต้องทดสอบกับ Cloud จริง
- ภาระงานจริง/ค่าใช้จ่าย LINE ขึ้นกับวิธีส่งและนโยบายของ LINE OA. ห้ามใช้ข้อมูลผู้ป่วยจริงจนได้รับอนุมัติจาก IT และ Data Privacy/PDPA ขององค์กร; การลบไฟล์ใน Blob ไม่ลบสำเนาจาก LINE

## H. Tests / ความพร้อม
ตรวจ node --check ของ Netlify Functions และทดสอบ mock เพิ่ม 6 รายการ: internal dispatch HMAC, raw webhook signature, ordering/dedup, group allowlist, signed image URLs/expiry และ failed blob write cleanup. รวมทดสอบเดิม 29 รายการใน local run: 27 pass, 2 Sharp skipped เพราะ local workspace ยังไม่มี native dependency. ก่อนหน้านี้ Cloud Shell ของผู้ใช้ทดสอบ Sharp รวม 23/23 แล้ว. ผล Cloud end-to-end ยังไม่ยืนยัน. ต้องทดสอบ Netlify + LINE จริงก่อนประกาศพร้อม production.
