'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), crypto=require('node:crypto');
const {dispatchBody,verifyDispatch,origin}=require('../netlify/lib/config.cjs');
const {parseWebhook,ingestWebhook,jobId}=require('../netlify/lib/webhook-core.cjs');
const {blobAdapter,verifyUrl,imageResponse,purgeResults,TTL}=require('../netlify/lib/blob-adapter.cjs');
const now=1800000000000,secret='test-secret-only-with-at-least-32-chars',base='https://example.netlify.app';
const allowed='C'+'a'.repeat(32),group=allowed;
const event=(type,id,ts=now)=>({type:'message',webhookEventId:id,timestamp:ts,replyToken:'demo-reply',source:{type:'group',groupId:group,userId:'U1'},message:{type,id,text:type==='text'?'/bpk':undefined}});
test('Netlify internal dispatch is authenticated, bound to job and expires',()=>{
  const id='a'.repeat(64), p=dispatchBody(id,secret,now);
  assert.equal(verifyDispatch(p.body,p.signature,secret,now),id);
  assert.equal(verifyDispatch(p.body.replace(id,'b'.repeat(64)),p.signature,secret,now),null);
  assert.equal(verifyDispatch(p.body,p.signature,secret,now+300001),null);
  assert.equal(verifyDispatch(p.body,'0'.repeat(64),secret,now),null);
  assert.equal(origin({WM_PUBLIC_BASE_URL:base}),base);
  assert.throws(()=>origin({WM_PUBLIC_BASE_URL:'http://example.netlify.app'}));
  assert.throws(()=>origin({WM_PUBLIC_BASE_URL:base+'/unexpected'}));
});
test('webhook authenticates exact raw payload and supports LINE verify event',()=>{
  const raw=Buffer.from('{"events":[]}'),signature=crypto.createHmac('sha256',secret).update(raw).digest('base64');
  assert.deepEqual(parseWebhook(raw,signature,secret),{status:200,events:[]});
  assert.equal(parseWebhook(Buffer.from('{"events":[1]}'),signature,secret).status,401);
  const bad=Buffer.from('{"events":null}'),badSig=crypto.createHmac('sha256',secret).update(bad).digest('base64');
  assert.equal(parseWebhook(bad,badSig,secret).status,400);
});
test('webhook ingests images before command and dispatches queued job once per request',async()=>{
  const command=event('text','command'),photo=event('image','photo'),calls=[];
  await ingestWebhook([command,photo,command],{
    allowed,store:{ingest:async e=>calls.push(['ingest',e.message.id])&&null},line:{reply:async()=>{}},
    findQueuedJob:async id=>id===jobId(command),dispatch:async id=>calls.push(['dispatch',id])
  });
  assert.equal(calls[0][1],'photo');
  assert.equal(calls.filter(c=>c[0]==='dispatch').length,1);
  assert.equal(calls.at(-1)[0],'dispatch');
});
test('unapproved group cannot dispatch jobs',async()=>{
  const cmd=event('text','other');cmd.source.groupId='C'+'b'.repeat(32);
  await ingestWebhook([cmd],{allowed,store:{ingest:async()=>null},line:{reply:async()=>{}},findQueuedJob:async()=>{throw Error('unexpected lookup')},dispatch:async()=>{throw Error('unexpected dispatch')}});
});
function mockStore(){
  const data=new Map();
  return {data,
    set:async(key,value,opts={})=>data.set(key,{value:Buffer.from(value),metadata:opts.metadata}),
    get:async key=>data.has(key)?new Uint8Array(data.get(key).value).buffer:null,
    getWithMetadata:async key=>{const item=data.get(key);return item?{data:new ReadableStream({start(c){c.enqueue(item.value);c.close();}}),metadata:item.metadata}:null;},
    delete:async key=>data.delete(key),
    async *list({prefix}){yield {blobs:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))};}
  };
}
test('Blobs store only processed outputs, signed links reject tampering and expire',async()=>{
  const assets=mockStore(),results=mockStore();
  await assets.set('logos/bpk.png',Buffer.from('test-logo'));
  const adapter=blobAdapter(assets,results,{base,secret,clock:()=>now});
  assert.equal((await adapter.getLogo('logos/bpk.png')).toString(),'test-logo');
  await assert.rejects(()=>adapter.getLogo('../secret'),/Invalid/);
  const msg=await adapter.saveResult('job',{original:Buffer.from('result-image'),preview:Buffer.from('preview')});
  assert.equal(results.data.size,2);
  assert.equal(msg.type,'image');
  assert.ok(verifyUrl(msg.originalContentUrl,secret,now));
  const tampered=new URL(msg.originalContentUrl);tampered.searchParams.set('key','logos/bpk.png');
  assert.equal(verifyUrl(tampered,secret,now),null);
  assert.equal(verifyUrl(msg.originalContentUrl,secret,now+TTL),null);
  const res=await imageResponse(new Request(msg.originalContentUrl),results,secret,now);
  assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'image/jpeg');assert.equal(await res.text(),'result-image');
  const head=await imageResponse(new Request(msg.originalContentUrl,{method:'HEAD'}),results,secret,now);
  assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),'12');
  const denied=await imageResponse(new Request(tampered),results,secret,now);
  assert.equal(denied.status,404);
  assert.equal(await purgeResults(results,{now:now+TTL}),2);
  assert.equal(results.data.size,0);
});
test('Blobs remove partial output after failed write',async()=>{
  const assets=mockStore(),results=mockStore(),set=results.set;
  results.set=async (key,...rest)=>{if(key.endsWith('preview.jpg'))throw Error('simulated upload failure');return set(key,...rest);};
  const adapter=blobAdapter(assets,results,{base,secret,clock:()=>now});
  await assert.rejects(()=>adapter.saveResult('job',{original:Buffer.from('a'),preview:Buffer.from('b')}),/failure/);
  assert.equal(results.data.size,0);
});
