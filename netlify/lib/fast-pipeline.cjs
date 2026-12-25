'use strict';
// Limit network work to two images; serialize Sharp transforms to bound peak memory.
// LINE's reply token is short-lived. Keep a margin for the final HTTPS reply.
const START_MS=41_000,RENDER_MS=44_000,SAVE_MS=47_000,REPLY_MS=52_000;
function deadlineError(){const e=new Error('Reply time budget exhausted');e.code='WM_REPLY_BUDGET';return e;}
function assertTime(job,limit,clock){if(clock()-job.receivedAt>=limit)throw deadlineError();}
function classify(error){
  if(error?.code==='WM_REPLY_BUDGET')return 'reply-budget';
  if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'network-timeout';
  const message=typeof error?.message==='string'?error.message:'';
  const http=/^LINE image unavailable \((\d{3})\)$/.exec(message);
  if(http)return 'line-image-http-'+http[1];
  if(/exceeds.*limit|oversized|pixel limit|too many pixels/i.test(message))return 'size-limit';
  if(/unsupported|not an image|animated image|invalid image|input buffer|corrupt/i.test(message))return 'invalid-image';
  if(/missing.*logo|logo must/i.test(message))return 'logo-unavailable';
  return 'operation-failed';
}
async function mapTwoOrdered(items,preset,job,processImage){
  const output=new Array(items.length);
  let next=0,failed=false,firstError;
  async function worker(){
    while(!failed&&next<items.length){
      const index=next++;
      try{output[index]=await processImage(items[index],preset,job);}
      catch(e){if(!failed){failed=true;firstError=e;}return;}
    }
  }
  // Finish or drain active workers before the runner unlocks the Firestore queue.
  await Promise.all([worker(),worker()]);
  if(failed)throw firstError;
  return output;
}
function createImagePipeline({adapter,line,markImage,clock=()=>Date.now(),log=()=>{}}){
  const logos=new Map(),stats={completed:0,downloadMs:0,renderMs:0,saveMs:0,logoMs:0};
  let renderTail=Promise.resolve();
  async function processImage(item,preset,job){
    let stage='deadline',started=0;
    try{
      assertTime(job,START_MS,clock);
      stage='logo';started=clock();
      if(!logos.has(preset.assetPath)){
        // Share even an in-flight logo lookup across the two workers.
        logos.set(preset.assetPath,Promise.resolve().then(()=>adapter.getLogo(preset.assetPath)));
      }
      const logo=await logos.get(preset.assetPath);
      stats.logoMs+=clock()-started;
      stage='download';started=clock();
      assertTime(job,START_MS,clock);
      const photo=await line.getImage(item.id);
      stats.downloadMs+=clock()-started;
      // Serialize memory-heavy pixel rendering; network I/O can overlap this slot.
      stage='render-wait';
      const previous=renderTail;let release;
      renderTail=new Promise(resolve=>{release=resolve;});
      let output;
      await previous;
      try{
        stage='render';started=clock();
        assertTime(job,RENDER_MS,clock);
        output=await markImage(photo,logo,preset);
        stats.renderMs+=clock()-started;
      }finally{release();}
      stage='save';started=clock();
      assertTime(job,SAVE_MS,clock);
      const result=await adapter.saveResult(job.id,output);
      stats.saveMs+=clock()-started;stats.completed++;
      return result;
    }catch(error){
      // No image contents, IDs, URLs, tokens, exception details or file paths in logs.
      log('Watermark processing stage='+stage+' category='+classify(error)+' elapsedMs='+Math.max(0,clock()-job.receivedAt));
      if(stage==='download'&&['line-image-http-404','line-image-http-410'].includes(classify(error))){
        const unavailable=new Error('LINE original unavailable');unavailable.code='WM_SOURCE_UNAVAILABLE';throw unavailable;
      }
      throw error;
    }
  }
  return {processImage,stats};
}
module.exports={START_MS,RENDER_MS,SAVE_MS,REPLY_MS,mapTwoOrdered,createImagePipeline,classify};
