#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 <<'PY'
from pathlib import Path
import json
patches={
    "functions/src/job-runner.cjs":[
        ("const sleep=ms=>new Promise(r=>setTimeout(r,ms));",
         """const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function processSequential(images,preset,job,processImage){
  const out=[];
  for(const item of images)out.push(await processImage(item,preset,job));
  return out;
}"""),
        ("selectForJob=selectBatch,planForJob=planDelivery})",
         "selectForJob=selectBatch,planForJob=planDelivery,processBatch=processSequential})"),
        ("const chunk=plan.requests[no];const messages=[];\n      for(const item of chunk.images)messages.push(await processImage(item,p,job));",
         "const chunk=plan.requests[no];const messages=await processBatch(chunk.images,p,job,processImage);"),
        ("}catch(e){reason='processing-failed';if(!delivered.length)await replyText('ประมวลผลภาพไม่สำเร็จ กรุณาลองใหม่หรือติดต่อผู้ดูแล');return {status,delivered,reason};}",
         "}catch(e){reason=e?.code==='WM_REPLY_BUDGET'?'processing-time-budget':'processing-failed';if(!delivered.length)await replyText(reason==='processing-time-budget'?'ประมวลผลภาพไม่ทันเวลาตอบกลับ LINE กรุณาลอง Reply อีกครั้ง หรือแบ่งชุดเล็กลง':'ประมวลผลภาพไม่สำเร็จ กรุณาลองใหม่หรือติดต่อผู้ดูแล');return {status,delivered,reason};}"),
    ],
    "netlify/functions/process-job-background.mjs":[
        ("import smartBatchLib from '../lib/smart-batch.cjs';",
         "import smartBatchLib from '../lib/smart-batch.cjs';\nimport fastPipeline from '../lib/fast-pipeline.cjs';"),
        ("if(Date.now()-job.receivedAt>=40000){","if(Date.now()-job.receivedAt>=fastPipeline.START_MS){"),
        ("    const cache=new Map();","    const pipeline=fastPipeline.createImagePipeline({adapter,line,markImage,log:message=>console.warn(message)});"),
        ("    await runJob(job,{",
         "    const result=await runJob(job,{\n      processBatch:fastPipeline.mapTwoOrdered,"),
        ("allowPush:false,replyBudgetMs:45000,","allowPush:false,replyBudgetMs:fastPipeline.REPLY_MS,"),
        ("""      processImage:async(item,preset,activeJob)=>{
        if(Date.now()-activeJob.receivedAt>=33000)throw Error('Reply time budget exhausted');
        if(!cache.has(preset.assetPath))cache.set(preset.assetPath,await adapter.getLogo(preset.assetPath));
        const photo=await line.getImage(item.id);
        const output=await markImage(photo,cache.get(preset.assetPath),preset);
        if(Date.now()-activeJob.receivedAt>=39000)throw Error('Reply time budget exhausted');
        return adapter.saveResult(activeJob.id,output);
      }
    });""",
         """      processImage:pipeline.processImage
    });
    const timing=pipeline.stats;
    console.info('Watermark batch status='+result.status+' reason='+(result.reason||'none')+' delivered='+(result.delivered?.length||0)+' processed='+timing.completed+' elapsedMs='+(Date.now()-job.receivedAt)+' downloadMs='+timing.downloadMs+' renderMs='+timing.renderMs+' saveMs='+timing.saveMs);"""),
    ],
}
updates={}
for name,changes in patches.items():
    p=Path(name);s=p.read_text()
    for before,after in changes:
        if after in s: continue
        if s.count(before)!=1:
            raise SystemExit("Unexpected change in "+name+"; stop and review.")
        s=s.replace(before,after,1)
    updates[p]=s
pkg=Path("package.json")
data=json.loads(pkg.read_text())
build=data.get("scripts",{}).get("check:netlify")
if not isinstance(build,str) or "tests/direct-zip.test.cjs" not in build:
    raise SystemExit("Install Direct ZIP v1.4 before this patch.")
for name in ["netlify/lib/fast-pipeline.cjs","tests/fast-gallery.test.cjs"]:
    if not Path(name).is_file():raise SystemExit("Extract all files first: "+name)
for cmd in ["node --check netlify/lib/fast-pipeline.cjs","node --test tests/fast-gallery.test.cjs"]:
    if cmd not in build:build+=" && "+cmd
data["scripts"]["check:netlify"]=build
for p,s in updates.items():p.write_text(s)
pkg.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
print("Fast Gallery installed. Two network workers, one Sharp transform at a time; no Push or quality changes.")
PY
npm run check:netlify
npm test
printf '\nFast Gallery tests complete. Review git status before committing.\n'
