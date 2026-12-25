#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 <<'PY'
from pathlib import Path
import json
if not Path("netlify/lib/smart-store.cjs").exists():
    raise SystemExit("Install Smart Batch v1.2 first.")
patches = {
    "functions/src/job-runner.cjs": [
        ("replyBudgetMs=45000,selectForJob=selectBatch})",
         "replyBudgetMs=45000,selectForJob=selectBatch,planForJob=planDelivery})"),
        ("const plan=planDelivery(selection.entries,{allowPush});",
         "const plan=planForJob(selection.entries,{allowPush});"),
    ],
    "netlify/functions/process-job-background.mjs": [
        ("      selectForJob:smartBatchLib.selectSmartBatch,\n",
         "      selectForJob:smartBatchLib.selectSmartBatch,\n      planForJob:galleryLib.planGalleryDelivery,\n"),
        ("maxSettleMs:4400,maxImages:50,",
         "maxSettleMs:4400,maxImages:galleryLib.MAX_GALLERY_IMAGES,"),
    ],
    "netlify/lib/gallery.cjs": [
        ("const MAX=5;",
         "const MAX_GALLERY_IMAGES=10;"),
        ("entries.length>MAX)", "entries.length>MAX_GALLERY_IMAGES)"),
        ("token.length>600", "token.length>800"),
        ("function withGalleryReplies(line,options){",
         """// Only the Netlify Gallery adapter opts into a larger logical reply.
function planGalleryDelivery(images){
  if(!images.length)return {status:'empty',requests:[]};
  if(images.length>MAX_GALLERY_IMAGES)return {status:'too-many',count:images.length,requests:[]};
  return {status:'ready',count:images.length,requests:[{type:'reply',images}]};
}
function withGalleryReplies(line,options){"""),
        ("module.exports={flexGallery,withGalleryReplies,",
         "module.exports={MAX_GALLERY_IMAGES,planGalleryDelivery,flexGallery,withGalleryReplies,"),
    ],
    "netlify/lib/smart-store.cjs": [
        ("สูงสุด 5 ภาพต่อชุด", "สูงสุด 10 ภาพต่อชุด"),
    ],
    "netlify/lib/gallery-zip.cjs": [
        ("files.length>5", "files.length>10"),
        ("total>50_000_000", "total>100_000_000"),
    ],
    "netlify/lib/gallery-client.cjs": [
        ("files.length>5", "files.length>10"),
        ("total>50_000_000", "total>100_000_000"),
    ],
}
updates={}
for name, changes in patches.items():
    p=Path(name)
    s=p.read_text()
    for before,after in changes:
        if after in s: continue
        if s.count(before)!=1:
            raise SystemExit("Unexpected change in "+name+"; stop and review rather than overwrite.")
        s=s.replace(before,after,1)
    updates[p]=s
pkg=Path("package.json")
data=json.loads(pkg.read_text())
build=data.get("scripts",{}).get("check:netlify")
if not isinstance(build,str) or "tests/smart-batch.test.cjs" not in build:
    raise SystemExit("Missing Smart Batch v1.2 build check")
cmd="node --test tests/ten-photos.test.cjs"
if cmd not in build: build+=" && "+cmd
data["scripts"]["check:netlify"]=build
if not Path("tests/ten-photos.test.cjs").is_file():
    raise SystemExit("Missing tests/ten-photos.test.cjs. Extract the entire patch first.")
for p,s in updates.items(): p.write_text(s)
pkg.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
print("Ten-photo Gallery installed. No changes to credentials, logos or Push permissions.")
PY
npm run check:netlify
npm test
printf '\n10-photo Gallery tests complete. Review git status before committing.\n'
