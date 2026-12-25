'use strict';
const {selectBatch,planDelivery}=require('./batch-core.cjs');
const {randomUUID}=require('node:crypto');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function processSequential(images,preset,job,processImage){
  const out=[];
  for(const item of images)out.push(await processImage(item,preset,job));
  return out;
}
/**
 * Adapter contract: durable begin, pending, markSending, markDelivered, clearSending, finish.
 * Never resend an ambiguous reply or push. Keep queue locked for operator review if network outcome is uncertain.
 */
async function runJob(job,{store,line,loadPreset,processImage,allowPush=true,clock=()=>Date.now(),wait=sleep,settleMs=2400,maxSettleMs=6000,maxImages=50,replyBudgetMs=45000,selectForJob=selectBatch,planForJob=planDelivery,processBatch=processSequential}){
  const started=await store.begin(job.id);if(!started)return {status:'duplicate'};
  let delivered=[],status='failed',reason='',uncertain=false;
  const replyText=async text=>{if(!job.replyToken||clock()-job.receivedAt>=replyBudgetMs)return false;try{await line.reply(job.replyToken,[{type:'text',text}]);return true;}catch{return false;}};
  try{
    if(clock()-job.receivedAt>10*60*1000){reason='stale-job';return {status,delivered,reason};}
    if(job.command==='/help'){await replyText('ส่งรูปภาพ แล้วพิมพ์ /bpk /bsi /dbk /bdms3h /bdms4h /cancer หรือคำสั่ง Preset ที่เปิดใช้งาน');status='done';return {status,delivered};}
    const p=await loadPreset(job.command.slice(1));
    if(!p){await replyText('ไม่พบ Preset นี้หรือ Preset ถูกปิดใช้งาน');reason='unknown-preset';return {status,delivered,reason};}
    // A short settling window accommodates out-of-order webhooks without downloading images.
    await wait(settleMs);
    let waited=settleMs,selection;
    do{const pending=await store.pending(job.scope,job);selection=selectForJob(pending,{scope:job.scope,now:job.cutoff,before:job.cutoff,maxImages},job);if(!selection.incomplete.length&&selection.entries.length)break;if(waited>=maxSettleMs)break;await wait(600);waited+=600;}while(true);
    if(selection.ambiguous){reason='ambiguous-batch';await replyText('มีหลายชุดภาพ กรุณา Reply ที่รูปในชุดที่ต้องการ แล้วพิมพ์คำสั่งอีกครั้ง');return {status,delivered,reason};}
    if(selection.targetMissing){reason='quoted-image-unavailable';await replyText('ไม่พบภาพที่ Reply หรือภาพหมดอายุ กรุณาส่งภาพใหม่');return {status,delivered,reason};}
    if(selection.incomplete.length){reason='incomplete-image-set';await replyText('รับภาพในชุดยังไม่ครบ กรุณารอสักครู่แล้วพิมพ์คำสั่งอีกครั้ง');return {status,delivered,reason};}
    if(!selection.entries.length){reason='empty';await replyText('กรุณาส่งภาพก่อนพิมพ์คำสั่ง');return {status,delivered,reason};}
    if(selection.tooMany){reason='too-many';await replyText('จำนวนภาพเกิน '+maxImages+' ภาพ กรุณาแบ่งเป็นชุดเล็กลง');return {status,delivered,reason};}
    const plan=planForJob(selection.entries,{allowPush});
    if(plan.status!=='ready'){reason=plan.status;await replyText('จำนวนภาพเกิน 5 ภาพและไม่ได้เปิด Push กรุณาแบ่งชุด');return {status,delivered,reason};}
    for(let no=0;no<plan.requests.length;no++){
      const chunk=plan.requests[no];const messages=await processBatch(chunk.images,p,job,processImage);
      const ids=chunk.images.map(x=>x.id);
      let type=chunk.type,replyKey=null;
      if(type==='reply'&&(!job.replyToken||clock()-job.receivedAt>=replyBudgetMs)){if(!allowPush){reason='reply-expired';return {status,delivered,reason};}type='push';}
      if(type==='push')replyKey=randomUUID();
      await store.markSending(job.id,{chunk:no,type,retryKey:replyKey,ids});
      try{if(type==='reply')await line.reply(job.replyToken,messages);else await line.push(job.groupId,messages,replyKey);}
      catch(e){
        // Only a definitive invalid-token rejection can safely change reply to push.
        if(type==='reply'&&e.invalidReply&&!e.uncertain&&allowPush){type='push';replyKey=randomUUID();await store.markSending(job.id,{chunk:no,type,retryKey:replyKey,ids});try{await line.push(job.groupId,messages,replyKey);}catch(pushError){uncertain=!!pushError.uncertain;reason='push-failed';if(!uncertain)await store.clearSending(job.id);return {status:uncertain?'uncertain':status,delivered,reason};}}
        else{uncertain=!!e.uncertain;reason=type+'-failed';if(!uncertain)await store.clearSending(job.id);return {status:uncertain?'uncertain':status,delivered,reason};}
      }
      // If persistence fails after sending, the stored attempt is left in place and recovery blocks.
      try{await store.markDelivered(job.id,ids);}catch{uncertain=true;reason='delivery-record-failed';return {status:'uncertain',delivered,reason};}
      delivered.push(...ids);
    }
    status='done';return {status,delivered};
  }catch(e){reason=e?.code==='WM_REPLY_BUDGET'?'processing-time-budget':e?.code==='WM_SOURCE_UNAVAILABLE'?'source-image-unavailable':e?.code==='WM_SET_TOO_LARGE'?'too-many':'processing-failed';if(!delivered.length)await replyText(reason==='processing-time-budget'?'ประมวลผลภาพไม่ทันเวลาตอบกลับ LINE กรุณาลอง Reply อีกครั้ง หรือแบ่งชุดเล็กลง':reason==='source-image-unavailable'?'LINE ไม่สามารถดึงภาพต้นฉบับได้แล้ว กรุณาส่งภาพชุดนี้ใหม่':reason==='too-many'?'จำนวนภาพเกิน '+maxImages+' ภาพ กรุณาแบ่งเป็นชุดเล็กลง':'ประมวลผลภาพไม่สำเร็จ กรุณาลองใหม่หรือติดต่อผู้ดูแล');return {status,delivered,reason};}
  finally{await store.finish(job.id,{status:uncertain?'uncertain':status,delivered,reason,scope:job.scope});}
}
module.exports={runJob};
