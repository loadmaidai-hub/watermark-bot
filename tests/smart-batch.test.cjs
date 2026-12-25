'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {smartStore,indexId}=require('../netlify/lib/smart-store.cjs');
const {selectSmartBatch,batchKey}=require('../netlify/lib/smart-batch.cjs');
const {DEFAULT_TTL_MS}=require('../functions/src/batch-core.cjs');
const {hash}=require('../functions/src/security.cjs');
const {runJob}=require('../functions/src/job-runner.cjs');
const now=1800000000000,group='C'+'a'.repeat(32),other='C'+'b'.repeat(32);
const scope=(user,g=group)=>hash(g+':'+user);
let sequence=0;
const event=(message,user='Uphotographer',g=group,t=now)=>({type:'message',webhookEventId:'event'+(++sequence),timestamp:t,replyToken:'r'+sequence,source:{type:'group',groupId:g,userId:user},message});
const photo=(id,setId,index,total,user,g,t)=>event({type:'image',id,contentProvider:{type:'line'},...(setId?{imageSet:{id:setId,index,total}}:{})},user,g,t);
const cmd=(text,quotedMessageId,user='Uoperator',g=group,t=now)=>event({type:'text',id:'command'+sequence,text,...(quotedMessageId!==undefined?{quotedMessageId}:{})},user,g,t);
function fakeDb(){
  const map=new Map();
  function ref(coll,id){const r={coll,id,path:coll+'/'+id};r.get=async()=>snapshot(r);return r;}
  const snapshot=r=>({exists:map.has(r.path),data:()=>map.has(r.path)?structuredClone(map.get(r.path)):undefined});
  return {map,collection:coll=>({doc:id=>ref(coll,id)}),runTransaction:async fn=>{
    let written=false;const writes=[];
    const tx={get:async r=>{assert.equal(written,false,'Firestore requires all reads before writes');return snapshot(r);},set:(r,data,opts)=>{written=true;writes.push([r,data,opts]);}};
    const result=await fn(tx);
    for(const [r,data,opts] of writes)map.set(r.path,structuredClone(opts?.merge?{...map.get(r.path),...data}:data));
    return result;
  }};
}
const Timestamp={fromMillis:x=>x};
function setup(){const db=fakeDb();return {db,store:smartStore(db,{pending:async scope=>db.map.get('watermark_queues/'+scope)?.pending||[]},Timestamp)};}
const data=(db,c,id)=>db.map.get(c+'/'+id);
const jobFor=(db,e)=>data(db,'watermark_jobs',hash(e.webhookEventId));
const queueFor=(db,u,g=group)=>data(db,'watermark_queues',scope(u,g));
const pending=(ids,sets,s=scope('Uphotographer'))=>ids.map((id,i)=>({id,scope:s,timestamp:now,setId:sets[i],index:sets[i]?sets.slice(0,i+1).filter(x=>x===sets[i]).length:null,total:sets[i]?sets.filter(x=>x===sets[i]).length:null}));
const opts={scope:scope('Uphotographer'),now,before:now,maxImages:50};

test('reply to one multi-image set only selects that set even when other sets interleave',()=>{
  const entries=[
    {id:'a2',scope:opts.scope,timestamp:now,setId:'A',index:2,total:2},
    {id:'b1',scope:opts.scope,timestamp:now,setId:'B',index:1,total:2},
    {id:'a1',scope:opts.scope,timestamp:now,setId:'A',index:1,total:2},
    {id:'b2',scope:opts.scope,timestamp:now,setId:'B',index:2,total:2}
  ];
  const selected=selectSmartBatch(entries,opts,{photoTarget:{messageId:'a2',key:'set:A'}});
  assert.deepEqual(selected.entries.map(e=>e.id),['a1','a2']);
  assert.deepEqual(selected.incomplete,[]);
  assert.equal(selectSmartBatch(entries,opts,{}).ambiguous,true);
});
test('unquoted command accepts one set; separately sent single photos are ambiguous',()=>{
  assert.equal(selectSmartBatch(pending(['a','b'],['A','A']),opts,{}).entries.length,2);
  assert.equal(selectSmartBatch(pending(['a','b'],[null,null]),opts,{}).ambiguous,true);
  assert.equal(selectSmartBatch(pending(['a'],[null]),opts,{}).entries.length,1);
});
test('quoted single selects only that image; unavailable or mismatched quote never falls back',()=>{
  const entries=pending(['a','b'],[null,null]);
  assert.deepEqual(selectSmartBatch(entries,opts,{photoTarget:{messageId:'a',key:'single:a'}}).entries.map(e=>e.id),['a']);
  assert.equal(selectSmartBatch(entries,opts,{photoTarget:{messageId:'missing',key:'single:missing'}}).targetMissing,true);
  assert.equal(selectSmartBatch(entries,opts,{photoTarget:{messageId:'a',key:'single:b'}}).targetMissing,true);
});
test('incomplete selected image set remains incomplete while unrelated sets cannot hold it up',()=>{
  const entries=[{id:'a',scope:opts.scope,timestamp:now,setId:'A',index:1,total:2},{id:'b',scope:opts.scope,timestamp:now,setId:'B',index:1,total:4}];
  const result=selectSmartBatch(entries,opts,{photoTarget:{messageId:'a',key:'set:A'}});
  assert.deepEqual(result.incomplete,[{key:'set:A',received:1,expected:2}]);
});
test('same-group operator can reply to another member image and job uses the original sender scope',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1','A',1,2),group,now);
  await store.ingest(photo('a2','A',2,2),group,now);
  await store.ingest(photo('b1','B',1,1),group,now);
  const e=cmd('/bpk','a2');
  assert.equal(await store.ingest(e,group,now),null);
  const j=jobFor(db,e);
  assert.equal(j.scope,scope('Uphotographer'));assert.equal(j.groupId,group);assert.equal(j.replyToken,e.replyToken);
  assert.deepEqual(j.photoTarget,{messageId:'a2',key:'set:A'});
  assert.equal(queueFor(db,'Uphotographer').activeJob,j.id);
  assert.equal(queueFor(db,'Uoperator'),undefined);
  assert.deepEqual(selectSmartBatch(queueFor(db,'Uphotographer').pending,opts,j).entries.map(e=>e.id),['a1','a2']);
  const idx=data(db,'watermark_image_index',indexId(group,'a2'));
  assert.deepEqual(Object.keys(idx).sort(),['archiveId','key','scope','timestamp']);
});
test('unauthorized group and cross-group quote are rejected; only same group metadata is consulted',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1',null,0,0,'Uphotographer',group),group,now);
  const blocked=cmd('/dbk','a1','Uoperator',other);
  assert.equal(await store.ingest(blocked,group,now),null);assert.equal(jobFor(db,blocked),undefined);
  const reply=await store.ingest(blocked,other,now);
  assert.match(reply.text,/ไม่พบภาพ/);assert.equal(jobFor(db,blocked),undefined);
});
test('duplicate requests and concurrent commands for a locked sender never create a second job',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1',null),group,now);
  const first=cmd('/bpk','a1'),second=cmd('/dbk','a1','Uother');
  await store.ingest(first,group,now);
  assert.equal(await store.ingest(first,group,now),null);
  assert.match((await store.ingest(second,group,now)).text,/กำลังประมวลผล/);
  assert.equal(jobFor(db,second),undefined);
  assert.equal([...db.map.keys()].filter(k=>k.startsWith('watermark_jobs/')).length,1);
});
test('archived image stays selectable after consumption and queue expiry; old legacy index and unknown quote cannot fall back',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1','A',1,2),group,now);
  await store.ingest(photo('a2','A',2,2),group,now);
  await store.ingest(photo('b1',null),group,now);
  const first=cmd('/bpk','a1');
  await store.ingest(first,group,now);
  const j1=jobFor(db,first);
  assert.deepEqual(selectSmartBatch(await store.pending(j1.scope,j1),opts,j1).entries.map(e=>e.id),['a1','a2']);
  // Simulate successful delivery followed by normal queue cleanup.
  const q=queueFor(db,'Uphotographer');
  q.pending=q.pending.filter(e=>!['a1','a2'].includes(e.id));delete q.activeJob;
  db.map.delete('watermark_queues/'+j1.scope);
  const later=now+365*86400000;
  const second=cmd('/dbk','a2','Uoperator',group,later);
  assert.equal(await store.ingest(second,group,later),null);
  const j2=jobFor(db,second);
  assert.equal(j2.command,'/dbk');assert.notEqual(j2.id,j1.id);
  assert.equal(j2.photoArchiveId,j1.photoArchiveId);
  assert.deepEqual(selectSmartBatch(await store.pending(j2.scope,j2),{...opts,now:later,before:later},j2).entries.map(e=>e.id),['a1','a2']);
  const missing=cmd('/bpk','not-an-image','Uoperator',group,later);
  assert.match((await store.ingest(missing,group,later)).text,/ไม่พบภาพ/);
  const legacy={scope:j1.scope,key:'single:legacy',timestamp:now,expireAt:now+DEFAULT_TTL_MS};
  db.map.set('watermark_image_index/'+indexId(group,'legacy'),legacy);
  const expired=cmd('/bpk','legacy','Uoperator',group,later);
  assert.match((await store.ingest(expired,group,later)).text,/หมดอายุ/);
  assert.equal(jobFor(db,expired),undefined);
});
test('/cancel only clears the command sender queue, even if it quotes another member photo',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1',null),group,now);
  await store.ingest(photo('op',null,0,0,'Uoperator'),group,now);
  await store.ingest(cmd('/cancel','a1'),group,now);
  assert.deepEqual(queueFor(db,'Uoperator').pending,[]);
  assert.equal(queueFor(db,'Uphotographer').pending.length,1);
});
test('ordinary article text is never interpreted as a command or stored',async()=>{
  const {db,store}=setup();
  await store.ingest(event({type:'text',id:'news',text:'ข่าวสำหรับ BPK'}),group,now);
  assert.equal(db.map.size,0);
});
function harness(entries,target){
  const sent=[],marked=[],finished=[];
  const job={id:'j',scope:opts.scope,groupId:group,command:'/bpk',cutoff:now,receivedAt:now,replyToken:'r',...(target?{photoTarget:target}:{})};
  const store={begin:async()=>true,pending:async()=>entries,markSending:async()=>{},markDelivered:async(id,ids)=>marked.push(...ids),clearSending:async()=>{},finish:async(id,r)=>finished.push(r)};
  const deps={store,line:{reply:async(t,m)=>sent.push(m),push:async()=>{throw Error('unexpected push');}},loadPreset:async()=>({}),processImage:async x=>({type:'image',id:x.id}),allowPush:false,clock:()=>now,wait:async()=>{},settleMs:0,maxSettleMs:0,selectForJob:selectSmartBatch};
  return {job,deps,sent,marked,finished};
}
test('job runner sends only targeted set and acknowledges just its image IDs',async()=>{
  const h=harness(pending(['a','b','c'],['A','B','A']),{messageId:'a',key:'set:A'});
  const r=await runJob(h.job,h.deps);
  assert.equal(r.status,'done');assert.deepEqual(h.marked,['a','c']);
  assert.deepEqual(h.sent[0].map(m=>m.id),['a','c']);
});
test('ambiguous or missing quote produces text, never processes or consumes unrelated pictures',async()=>{
  for(const [target,reason] of [[null,'ambiguous-batch'],[{messageId:'missing',key:'single:missing'},'quoted-image-unavailable']]){
    const h=harness(pending(['a','b'],['A','B']),target);
    h.deps.processImage=async()=>{throw Error('must not process images');};
    const r=await runJob(h.job,h.deps);
    assert.equal(r.reason,reason);assert.equal(h.marked.length,0);assert.equal(h.sent[0][0].type,'text');
  }
});

test('missing set totals or duplicate indexes do not silently deliver partial image sets',()=>{
  const rows=pending(['a','b'],['A','A']);
  const target={photoTarget:{messageId:'a',key:'set:A'}};
  assert.equal(selectSmartBatch(rows.map(e=>({...e,total:null})),opts,target).incomplete.length,1);
  assert.equal(selectSmartBatch(rows.map(e=>({...e,index:1})),opts,target).incomplete.length,1);
});

test('archived reply reloads exact set when a late image webhook completes it',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1','A',1,2),group,now);
  const e=cmd('/dbk','a1');await store.ingest(e,group,now);
  const j=jobFor(db,e);
  assert.equal(selectSmartBatch(await store.pending(j.scope,j),opts,j).incomplete.length,1);
  await store.ingest(photo('a2','A',2,2),group,now+1);
  await store.ingest(photo('b1','B',1,1),group,now+1);
  assert.deepEqual(selectSmartBatch(await store.pending(j.scope,j),opts,j).entries.map(e=>e.id),['a1','a2']);
});
test('unquoted commands still use only recent pending images; archived cancelled images require explicit reply',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1',null),group,now);
  await store.ingest(cmd('/cancel',undefined,'Uphotographer'),group,now);
  const archived=cmd('/bpk','a1','Uphotographer',group,now+DEFAULT_TTL_MS+1000);
  await store.ingest(archived,group,now+DEFAULT_TTL_MS+1000);
  const j=jobFor(db,archived);
  assert.equal((await store.pending(j.scope,j)).length,1);
  assert.deepEqual(await store.pending(j.scope,{}),[]);
  assert.equal(selectSmartBatch(await store.pending(j.scope,j),{...opts,now:now+DEFAULT_TTL_MS+1000,before:now+DEFAULT_TTL_MS+1000},{}).entries.length,0);
});
test('oversized archives are bounded and explicit reply never delivers a partial set',async()=>{
  const {db,store}=setup();
  for(let i=1;i<=11;i++)await store.ingest(photo('large'+i,'large',i,11),group,now);
  const e=cmd('/dbk','large11');
  assert.match((await store.ingest(e,group,now)).text,/เกิน 10/);
  assert.equal(jobFor(db,e),undefined);
  const idx=data(db,'watermark_image_index',indexId(group,'large11'));
  const saved=data(db,'watermark_photo_sets',idx.archiveId);
  assert.equal(saved.oversized,true);assert.ok(saved.entries.length<=10);
  assert.equal('expireAt' in saved,false);assert.equal('expireAt' in idx,false);
});
test('expired original source produces resend prompt without consuming any images',async()=>{
  const h=harness(pending(['a','b'],['A','A']),{messageId:'a',key:'set:A'});
  h.deps.processImage=async()=>{const e=new Error('unavailable');e.code='WM_SOURCE_UNAVAILABLE';throw e;};
  const r=await runJob(h.job,h.deps);
  assert.equal(r.reason,'source-image-unavailable');assert.deepEqual(h.marked,[]);
  assert.match(h.sent[0][0].text,/ส่งภาพชุดนี้ใหม่/);
});

test('two successful archived jobs with different presets fetch the same original IDs, not previous results',async()=>{
  const {db,store}=setup();
  await store.ingest(photo('a1','A',1,2),group,now);
  await store.ingest(photo('a2','A',2,2),group,now);
  await store.ingest(photo('b1',null),group,now);
  const fetched=[],sent=[];
  for(const [preset,t] of [['bpk',now],['dbk',now+30*86400000]]){
    const e=cmd('/'+preset,'a2','Uoperator',group,t);await store.ingest(e,group,t);
    const j=jobFor(db,e);
    const r=await runJob(j,{
      store:{...store,begin:async()=>true,markSending:async()=>{},markDelivered:async(id,ids)=>{const q=queueFor(db,'Uphotographer');q.pending=q.pending.filter(e=>!ids.includes(e.id));},finish:async()=>{delete queueFor(db,'Uphotographer').activeJob;}},
      line:{reply:async(token,m)=>sent.push(m),push:async()=>assert.fail('no Push')},
      loadPreset:async id=>({id}),
      processImage:async (item,p)=>{fetched.push([item.id,p.id]);return {type:'image',id:item.id,preset:p.id};},
      allowPush:false,clock:()=>t,wait:async()=>{},settleMs:0,maxSettleMs:0,maxImages:10,selectForJob:selectSmartBatch
    });
    assert.equal(r.status,'done');assert.deepEqual(r.delivered,['a1','a2']);
  }
  assert.deepEqual(fetched,[['a1','bpk'],['a2','bpk'],['a1','dbk'],['a2','dbk']]);
  assert.equal(sent.length,2);
});
