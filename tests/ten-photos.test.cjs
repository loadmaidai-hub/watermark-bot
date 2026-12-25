'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Script}=require('node:vm');
const {randomUUID}=require('node:crypto');
const {signedUrl,TTL}=require('../netlify/lib/blob-adapter.cjs');
const {mac}=require('../netlify/lib/config.cjs');
const {MAX_GALLERY_IMAGES,planGalleryDelivery,flexGallery,withGalleryReplies,galleryUrl,verifyGallery,galleryResponse,downloadScript}=require('../netlify/lib/gallery.cjs');
const {buildZip,crc32}=require('../netlify/lib/gallery-zip.cjs');
const {selectSmartBatch}=require('../netlify/lib/smart-batch.cjs');
const {runJob}=require('../functions/src/job-runner.cjs');
const {planDelivery}=require('../functions/src/batch-core.cjs');
const now=1800000000000,base='https://watermark-bot.netlify.app',secret='test-only-signing-secret-do-not-use-live';
const opts={base,secret,now,label:'BPK'};
const entries=n=>Array.from({length:n},(_,i)=>[now+TTL+i,randomUUID()]);
const image=([t,id])=>({type:'image',originalContentUrl:signedUrl(base,'results/'+t+'/'+id+'/original.jpg',t,secret),previewImageUrl:signedUrl(base,'results/'+t+'/'+id+'/preview.jpg',t,secret)});
test('6 to 10 photos fit in one ordered Flex bubble; signed gallery URL stays within LINE limits',async()=>{
  assert.equal(MAX_GALLERY_IMAGES,10);
  for(let n=6;n<=10;n++){
    const e=entries(n),m=e.map(image),flex=flexGallery(m,opts),body=flex.contents.body.contents;
    assert.equal(flex.type,'flex');assert.equal(flex.contents.type,'bubble');
    const photos=body[1].contents.flatMap(row=>row.contents);
    assert.deepEqual(photos.map(p=>p.url),m.map(p=>p.previewImageUrl));
    assert.deepEqual(photos.map(p=>p.action.uri),m.map(p=>p.originalContentUrl));
    const url=body.at(-1).action.uri;
    assert.ok(url.length<=1000);
    assert.ok(Buffer.byteLength(JSON.stringify(flex.contents))<=30_000);
    assert.deepEqual(verifyGallery(url,secret,now),e);
    const res=galleryResponse(new Request(galleryUrl(e,base,secret,now)),opts);
    assert.equal(res.status,200);
    assert.equal(((await res.text()).match(/data-original href=/g)||[]).length,n);
  }
});
test('oversized galleries are rejected even when signed and legacy signed links still verify',()=>{
  const e=entries(11);
  assert.throws(()=>flexGallery(e.map(image),opts));
  assert.throws(()=>galleryUrl(e,base,secret,now));
  const old=entries(5),oldPayload=Buffer.from(JSON.stringify(old)).toString('base64url');
  const u=new URL('/.netlify/functions/watermark-gallery',base);
  u.searchParams.set('g',oldPayload);u.searchParams.set('s',mac(secret,'gallery:v1:'+oldPayload));
  assert.deepEqual(verifyGallery(u,secret,now),old);
  const payload=Buffer.from(JSON.stringify(e)).toString('base64url');
  u.searchParams.set('g',payload);u.searchParams.set('s',mac(secret,'gallery:v1:'+payload));
  assert.equal(verifyGallery(u,secret,now),null);
});
test('Gallery planner creates a single reply for ten; original native delivery still enforces five',()=>{
  const photos=entries(10);
  assert.deepEqual(planGalleryDelivery(photos),{status:'ready',count:10,requests:[{type:'reply',images:photos}]});
  assert.equal(planGalleryDelivery([]).status,'empty');
  assert.equal(planGalleryDelivery(entries(11)).status,'too-many');
  assert.equal(planDelivery(photos,{allowPush:false}).status,'push-authorization-required');
  assert.equal(planDelivery(photos,{allowPush:true}).requests.length,2);
});
function harness(n,failAt){
  const photos=Array.from({length:n},(_,i)=>({scope:'owner',id:'a'+i,setId:'A',index:i+1,total:n,timestamp:now}));
  const other={scope:'owner',id:'other',setId:null,index:null,total:null,timestamp:now};
  const pending=[other,...photos.slice().reverse()];
  const sent=[],marked=[],attempts=[],processed=[];
  const output=entries(n).map(image);
  const job={id:'job',scope:'owner',groupId:'g',command:'/bpk',cutoff:now,receivedAt:now,replyToken:'r',photoTarget:{messageId:'a0',key:'set:A'}};
  const store={begin:async()=>true,pending:async()=>pending,markSending:async(id,a)=>attempts.push(a),markDelivered:async(id,ids)=>marked.push(...ids),clearSending:async()=>{},finish:async()=>{}};
  const line=withGalleryReplies({reply:async(t,m)=>sent.push(m),push:async()=>assert.fail('Push must not run')},opts);
  const deps={store,line,loadPreset:async()=>({}),processImage:async item=>{processed.push(item.id);if(item.index===failAt)throw Error('simulated processing failure');return output[item.index-1];},allowPush:false,clock:()=>now,wait:async()=>{},settleMs:0,maxSettleMs:0,maxImages:MAX_GALLERY_IMAGES,selectForJob:selectSmartBatch,planForJob:planGalleryDelivery};
  return {job,deps,sent,marked,attempts,photos,processed,output};
}
test('Reply to one photo selects all ten from its news set without consuming other photos',async()=>{
  const h=harness(10);
  const r=await runJob(h.job,h.deps);
  assert.equal(r.status,'done');
  assert.deepEqual(h.processed,h.photos.map(p=>p.id));
  assert.deepEqual(h.marked,h.photos.map(p=>p.id));
  assert.equal(h.sent.length,1);assert.equal(h.sent[0].length,1);
  assert.deepEqual(h.sent[0][0],flexGallery(h.output,opts));
  assert.equal(h.attempts.length,1);assert.equal(h.attempts[0].type,'reply');
});
test('eleven photos are rejected before processing; interrupted ten-photo job consumes no images',async()=>{
  const over=harness(11),failed=harness(10,8);
  const r=await runJob(over.job,over.deps);
  assert.equal(r.reason,'too-many');assert.equal(over.processed.length,0);assert.equal(over.marked.length,0);
  assert.match(over.sent[0][0].text,/10/);
  const f=await runJob(failed.job,failed.deps);
  assert.equal(f.reason,'processing-failed');assert.equal(failed.marked.length,0);
  assert.equal(failed.attempts.length,0);assert.equal(failed.sent[0][0].type,'text');
});
test('browser ZIP downloads all ten originals with stable filenames and original bytes',async()=>{
  const actual=Array.from({length:10},(_,i)=>Uint8Array.from([255,216,i,255,217]));
  const files=actual.map((data,i)=>({name:'watermark-'+String(i+1).padStart(2,'0')+'.jpg',data}));
  const urls=actual.map((_,i)=>'https://example.com/'+i);
  let click,created,reads=[];
  const button={disabled:false,addEventListener:(name,fn)=>{click=fn;}},status={textContent:''},ready={hidden:true,click:()=>{}};
  const document={querySelectorAll:()=>urls.map(href=>({href})),getElementById:id=>({zip:button,status,ready}[id])};
  const fetch=async url=>{reads.push(url);return new Response(actual[urls.indexOf(url)],{headers:{'content-type':'image/jpeg'}});};
  new Script(downloadScript()).runInNewContext({document,fetch,Uint8Array,Uint32Array,DataView,TextEncoder,Blob,URL:{createObjectURL:blob=>{created=blob;return 'blob:test';},revokeObjectURL:()=>{}},Error,Array,Number,String});
  await click();
  assert.equal(ready.hidden,false);assert.deepEqual(reads,urls);
  const archive=Buffer.from(await created.arrayBuffer());
  assert.deepEqual(archive,Buffer.from(await buildZip(files).arrayBuffer()));
  const end=archive.length-22;
  assert.equal(archive.readUInt16LE(end+10),10);
  let offset=0;
  for(const {name,data} of files){
    assert.equal(archive.readUInt32LE(offset+14),crc32(data));
    const len=archive.readUInt32LE(offset+18),nl=archive.readUInt16LE(offset+26);
    assert.equal(archive.subarray(offset+30,offset+30+nl).toString(),name);
    assert.deepEqual(archive.subarray(offset+30+nl,offset+30+nl+len),Buffer.from(data));
    offset+=30+nl+len;
  }
  assert.throws(()=>buildZip([...files,files[0]]));
});
