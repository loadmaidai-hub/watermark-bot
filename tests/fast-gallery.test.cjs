'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {mapTwoOrdered,createImagePipeline,START_MS,RENDER_MS,SAVE_MS,REPLY_MS}=require('../netlify/lib/fast-pipeline.cjs');
const {runJob}=require('../functions/src/job-runner.cjs');
const {planGalleryDelivery,withGalleryReplies,verifyGallery}=require('../netlify/lib/gallery.cjs');
const {selectSmartBatch}=require('../netlify/lib/smart-batch.cjs');
const {signedUrl,TTL}=require('../netlify/lib/blob-adapter.cjs');
const now=1800000000000,base='https://watermark-bot.netlify.app',secret='test-signing-secret-never-used-with-production';
const photos=Array.from({length:10},(_,i)=>({id:'image-'+i,scope:'owner',timestamp:now,setId:'A',index:i+1,total:10}));
const job={id:'job',scope:'owner',groupId:'g',command:'/bsi',cutoff:now,receivedAt:now,replyToken:'r',photoTarget:{messageId:photos[0].id,key:'set:A'}};
const preset={assetPath:'logos/bsi.png'};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
test('two workers overlap I/O, render only one photo at a time, share logo and preserve all ten in order',async()=>{
  let outstanding=0,maxOutstanding=0,rendering=0,maxRender=0,download=0,overlap=false,logoCalls=0;
  const outputs=[];
  const pipeline=createImagePipeline({
    clock:()=>now,
    adapter:{getLogo:async()=>{logoCalls++;await delay(1);return 'logo';},saveResult:async(id,out)=>{await delay(out.i%2?1:7);return out;}},
    line:{getImage:async id=>{download++;await delay(2);if(rendering)overlap=true;download--;return id;}},
    markImage:async (id,logo)=>{assert.equal(logo,'logo');rendering++;maxRender=Math.max(maxRender,rendering);if(download)overlap=true;await delay(4);rendering--;return {i:Number(id.split('-')[1])};}
  });
  const result=await mapTwoOrdered(photos,preset,job,async (...args)=>{
    outstanding++;maxOutstanding=Math.max(maxOutstanding,outstanding);
    try{const r=await pipeline.processImage(...args);outputs.push(r.i);return r;}
    finally{outstanding--;}
  });
  assert.equal(maxOutstanding,2);assert.equal(maxRender,1);assert.equal(logoCalls,1);
  assert.equal(overlap,true);assert.deepEqual(result.map(x=>x.i),photos.map((_,i)=>i));assert.equal(outputs.length,10);
  assert.equal(pipeline.stats.completed,10);
});
test('failure stops scheduling new work and waits for the other worker before rejecting',async()=>{
  let started=0,drained=false;
  await assert.rejects(()=>mapTwoOrdered(photos,preset,job,async()=>{const i=started++;if(i===0){await delay(1);throw Error('stop');}await delay(15);drained=true;}),/stop/);
  assert.equal(started,2);assert.equal(drained,true);
});
test('pipeline budget allows more headroom while reserving time for LINE reply; logs only safe categories',async()=>{
  let clock=now+START_MS,calls=0;const logs=[];
  const p=createImagePipeline({clock:()=>clock,log:m=>logs.push(m),adapter:{getLogo:async()=>{calls++;return 'logo';},saveResult:async()=>{}},line:{getImage:async()=>{}},markImage:async()=>{}});
  await assert.rejects(()=>p.processImage(photos[0],preset,job),{code:'WM_REPLY_BUDGET'});
  assert.equal(calls,0);assert.match(logs[0],/category=reply-budget/);
  assert.ok(START_MS>33_000&&START_MS<RENDER_MS&&RENDER_MS<SAVE_MS&&SAVE_MS<REPLY_MS&&REPLY_MS<60_000);
  assert.ok(!logs[0].includes(photos[0].id));assert.ok(!logs[0].includes('logos/'));
});
test('download and render errors log sanitized category rather than raw sensitive exception text',async()=>{
  const logs=[];
  const p=createImagePipeline({clock:()=>now,log:m=>logs.push(m),adapter:{getLogo:async()=>'<secret>',saveResult:async()=>{}},line:{getImage:async()=>{throw Error('unexpected https://private.example/secret?token=test');}},markImage:async()=>{}});
  await assert.rejects(()=>p.processImage(photos[0],preset,job));
  assert.match(logs[0],/stage=download category=operation-failed/);assert.ok(!logs[0].includes('https:'));assert.ok(!logs[0].includes('secret'));
});
function harness(failAt){
  const choices=[...photos.slice().reverse(),{id:'unrelated',scope:job.scope,timestamp:now,setId:null}];
  const sent=[],ack=[],attempts=[],finished=[];
  const out=photos.map(()=>{const t=now+TTL,id=randomUUID(),prefix='results/'+t+'/'+id+'/';return {type:'image',originalContentUrl:signedUrl(base,prefix+'original.jpg',t,secret),previewImageUrl:signedUrl(base,prefix+'preview.jpg',t,secret)};});
  const store={begin:async()=>true,pending:async()=>choices,markSending:async(id,a)=>attempts.push(a),markDelivered:async(id,ids)=>ack.push(...ids),clearSending:async()=>{},finish:async(id,result)=>finished.push(result)};
  const line=withGalleryReplies({reply:async(t,m)=>sent.push(m),push:async()=>assert.fail('No Push allowed')},{base,secret,now,label:'BSI'});
  const deps={store,line,loadPreset:async()=>preset,allowPush:false,clock:()=>now,wait:async()=>{},settleMs:0,maxSettleMs:0,maxImages:10,selectForJob:selectSmartBatch,planForJob:planGalleryDelivery,processBatch:mapTwoOrdered,processImage:async item=>{await delay(item.index%2?4:1);if(item.index===failAt){const e=Error('timeout');e.code='WM_REPLY_BUDGET';throw e;}return out[item.index-1];}};
  return {deps,ack,sent,attempts,finished,out};
}
test('real job runner uses one ordered Gallery reply with ten full-size direct ZIP links; no Push and no wrong set',async()=>{
  const h=harness(),r=await runJob(job,h.deps);
  assert.equal(r.status,'done');assert.deepEqual(h.ack,photos.map(x=>x.id));
  assert.equal(h.attempts.length,1);assert.equal(h.sent.length,1);assert.equal(h.sent[0].length,1);
  const body=h.sent[0][0].contents.body.contents;
  assert.deepEqual(body[1].contents.flatMap(row=>row.contents.map(i=>i.action.uri)),h.out.map(m=>m.originalContentUrl));
  const zip=body.at(-1).action.uri;
  assert.equal(new URL(zip).pathname,'/.netlify/functions/watermark-zip');
  assert.equal(verifyGallery(zip,secret,now).length,10);
});
test('time-budget failure does not acknowledge a subset, keeps images eligible for retry and sends specific Thai message',async()=>{
  const h=harness(7),r=await runJob(job,h.deps);
  assert.equal(r.reason,'processing-time-budget');assert.equal(h.ack.length,0);assert.equal(h.attempts.length,0);
  assert.equal(h.finished[0].status,'failed');assert.equal(h.sent[0][0].type,'text');assert.match(h.sent[0][0].text,/ไม่ทันเวลา/);
});

test('LINE 404 and 410 for original source are classified without exposing original IDs',async()=>{
  for(const status of [404,410]){
    const logs=[];
    const p=createImagePipeline({clock:()=>now,log:m=>logs.push(m),adapter:{getLogo:async()=>Buffer.from('logo'),saveResult:async()=>assert.fail('must not save')},line:{getImage:async()=>{throw Error('LINE image unavailable ('+status+')');}},markImage:async()=>assert.fail('must not render')});
    await assert.rejects(()=>p.processImage(photos[0],preset,job),{code:'WM_SOURCE_UNAVAILABLE'});
    assert.match(logs[0],new RegExp('category=line-image-http-'+status));assert.ok(!logs[0].includes(photos[0].id));
  }
});
