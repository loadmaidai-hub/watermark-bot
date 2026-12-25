#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# Cumulative patch: install v1.1 and v1.2 together, or retain v1.1 if already installed.
python3 <<'PY'
from pathlib import Path
import json
patches = {
    "netlify/functions/line-webhook.mjs": [
        ("import storeLib from '../../functions/src/firebase-store.cjs';",
         "import storeLib from '../../functions/src/firebase-store.cjs';\nimport smartStoreLib from '../lib/smart-store.cjs';"),
        ("const db=firestore(),store=firebaseStore(db),line=lineClient",
         "const db=firestore(),store=smartStoreLib.smartStore(db,firebaseStore(db)),line=lineClient"),
    ],
    "netlify/functions/process-job-background.mjs": [
        ("import imageLib from '../../functions/src/watermark.cjs';",
         "import imageLib from '../../functions/src/watermark.cjs';\nimport galleryLib from '../lib/gallery.cjs';"),
        ("    const cache=new Map();",
         "    const galleryLine=galleryLib.withGalleryReplies(line,{base:origin(process.env),secret:secret(process.env,'WM_IMAGE_SECRET',32),label:job.command.slice(1).toUpperCase()});\n    const cache=new Map();"),
        ("      store,line,loadPreset,allowPush:false,replyBudgetMs:45000,",
         "      store,line:galleryLine,loadPreset,allowPush:false,replyBudgetMs:45000,"),
        ("import galleryLib from '../lib/gallery.cjs';",
         "import galleryLib from '../lib/gallery.cjs';\nimport smartBatchLib from '../lib/smart-batch.cjs';"),
        ("      store,line:galleryLine,loadPreset,allowPush:false,replyBudgetMs:45000,",
         "      selectForJob:smartBatchLib.selectSmartBatch,\n      store,line:galleryLine,loadPreset,allowPush:false,replyBudgetMs:45000,"),
    ],
    "functions/src/job-runner.cjs": [
        ("maxImages=50,replyBudgetMs=45000})",
         "maxImages=50,replyBudgetMs=45000,selectForJob=selectBatch})"),
        ("selection=selectBatch(pending,{scope:job.scope,now:job.cutoff,before:job.cutoff,maxImages});",
         "selection=selectForJob(pending,{scope:job.scope,now:job.cutoff,before:job.cutoff,maxImages},job);"),
        ("    if(selection.incomplete.length){",
         "    if(selection.ambiguous){reason='ambiguous-batch';await replyText('มีหลายชุดภาพ กรุณา Reply ที่รูปในชุดที่ต้องการ แล้วพิมพ์คำสั่งอีกครั้ง');return {status,delivered,reason};}\n    if(selection.targetMissing){reason='quoted-image-unavailable';await replyText('ไม่พบภาพที่ Reply หรือภาพหมดอายุ กรุณาส่งภาพใหม่');return {status,delivered,reason};}\n    if(selection.incomplete.length){"),
    ],
    "netlify/lib/cleanup.cjs": [
        ("['watermark_events','watermark_jobs','watermark_queues']",
         "['watermark_events','watermark_jobs','watermark_queues','watermark_image_index']"),
    ]
}
updates={}
for name,changes in patches.items():
    p=Path(name)
    s=p.read_text()
    for before,after in changes:
        if after in s:
            continue
        if s.count(before)!=1:
            raise SystemExit("Unexpected change in "+name+"; stop and review rather than overwrite.")
        s=s.replace(before,after,1)
    updates[p]=s
pkg=Path("package.json")
data=json.loads(pkg.read_text())
build=data.get("scripts",{}).get("check:netlify")
if not isinstance(build,str) or "tests/netlify.test.cjs" not in build:
    raise SystemExit("Missing existing Netlify build check")
for cmd in ["node --check netlify/functions/watermark-gallery.mjs","node --test tests/gallery.test.cjs","node --check netlify/lib/smart-store.cjs","node --check netlify/lib/smart-batch.cjs","node --test tests/smart-batch.test.cjs"]:
    if cmd not in build:
        build+=" && "+cmd
data["scripts"]["check:netlify"]=build
for p,s in updates.items():
    p.write_text(s)
pkg.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
print("Smart Batch installed; existing configuration, logos, and secrets unchanged")
PY
npm run check:netlify
npm test
printf '\nSmart Batch tests complete. Review git status before committing.\n'
