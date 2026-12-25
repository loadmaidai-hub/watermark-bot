'use strict';
const {FieldValue,Timestamp}=require('firebase-admin/firestore');
const {normalizeImage,queueScope,DEFAULT_TTL_MS}=require('./batch-core.cjs');
const {hash}=require('./security.cjs');
const DAY=86400000,MAX_PENDING=100;
function firebaseStore(db){
  const jobs=db.collection('watermark_jobs'),queues=db.collection('watermark_queues'),events=db.collection('watermark_events');
  const expiry=now=>Timestamp.fromMillis(now+DAY);
  async function ingest(event,allowedGroup,now=Date.now()){
    const rawScope=queueScope(event,allowedGroup);
    if(!rawScope||event.type!=='message')return null;
    const scope=hash(rawScope),message=event.message||{},image=normalizeImage(event,allowedGroup),command=message.type==='text'?String(message.text||'').trim().toLowerCase():'';
    if(!image&&!/^\/[a-z0-9_-]{1,30}$/.test(command))return null;
    if(!Number.isFinite(Number(event.timestamp))||Number(event.timestamp)<now-DEFAULT_TTL_MS)return null;
    if(!event.webhookEventId&&!message.id)return null;
    const id=hash(event.webhookEventId||('message:'+message.id)),eRef=events.doc(id),qRef=queues.doc(scope),jobRef=jobs.doc(id);
    return db.runTransaction(async tx=>{
      const [ed,qd]=await Promise.all([tx.get(eRef),tx.get(qRef)]);
      if(ed.exists)return null;
      const state=qd.data()||{},pending=(state.pending||[]).filter(e=>Number.isFinite(e.timestamp)&&e.timestamp>=now-DEFAULT_TTL_MS);
      const saveQ=patch=>tx.set(qRef,{...patch,expireAt:expiry(now),updatedAt:Timestamp.fromMillis(now)},{merge:true});
      tx.set(eRef,{expireAt:expiry(now)});
      if(image){
        if(!Number.isFinite(image.timestamp)||image.timestamp<now-DEFAULT_TTL_MS)return null;
        if(pending.some(e=>e.id===image.id))return null;
        if(pending.length>=MAX_PENDING){saveQ({pending,overflow:true});return null;}
        pending.push({...image,scope});saveQ({pending});return null;
      }
      const reply=text=>({replyToken:event.replyToken,text});
      if(command==='/cancel'){
        if(state.blocked||state.activeJob)return reply('มีชุดภาพกำลังประมวลผลหรือรอผู้ดูแลตรวจสอบ');
        saveQ({pending:[],overflow:false});return reply('ล้างชุดภาพที่รอคำสั่งเรียบร้อย');
      }
      if(state.blocked)return reply('ระบบกำลังรอผู้ดูแลตรวจสอบการส่งภาพชุดก่อน');
      if(state.activeJob)return reply('กำลังประมวลผลชุดก่อน กรุณารอสักครู่');
      if(state.overflow&&command!=='/help')return reply('ชุดภาพเกินขีดจำกัด กรุณา /cancel แล้วส่งเป็นชุดเล็กลง');
      if(!Number.isFinite(Number(event.timestamp)))return null;
      tx.set(jobRef,{id,scope,groupId:allowedGroup,command,cutoff:Number(event.timestamp),receivedAt:now,replyToken:event.replyToken||'',status:'queued',expireAt:expiry(now),createdAt:Timestamp.fromMillis(now)});
      saveQ({pending,activeJob:id});return null;
    });
  }
  async function begin(id){
    const jobRef=jobs.doc(id);
    return db.runTransaction(async tx=>{
      const snap=await tx.get(jobRef),j=snap.data();
      if(!j||j.status!=='queued')return false;
      const qRef=queues.doc(j.scope),q=(await tx.get(qRef)).data();
      if(!q||q.activeJob!==id||q.blocked)return false;
      tx.update(jobRef,{status:'running',startedAt:Timestamp.now()});return true;
    });
  }
  async function pending(scope){return (await queues.doc(scope).get()).data()?.pending||[];}
  async function markSending(id,attempt){await jobs.doc(id).update({activeAttempt:attempt,attemptedAt:Timestamp.now()});}
  async function clearSending(id){await jobs.doc(id).update({activeAttempt:FieldValue.delete()});}
  async function markDelivered(id,ids){
    const jobRef=jobs.doc(id),wanted=new Set(ids);
    return db.runTransaction(async tx=>{
      const j=(await tx.get(jobRef)).data();if(!j)throw Error('Job missing');
      const qRef=queues.doc(j.scope),q=(await tx.get(qRef)).data();if(!q||q.activeJob!==id)throw Error('Queue ownership changed');
      tx.update(qRef,{pending:(q.pending||[]).filter(e=>!wanted.has(e.id)),updatedAt:Timestamp.now()});
      tx.update(jobRef,{activeAttempt:FieldValue.delete(),deliveredCount:FieldValue.increment(ids.length)});
    });
  }
  async function finish(id,result){
    const jobRef=jobs.doc(id),qRef=queues.doc(result.scope);
    return db.runTransaction(async tx=>{
      const [js,qs]=await Promise.all([tx.get(jobRef),tx.get(qRef)]),j=js.data(),q=qs.data();if(!j||!q||q.activeJob!==id)return;
      const uncertain=result.status==='uncertain'||!!j.activeAttempt;
      tx.update(jobRef,{status:uncertain?'uncertain':result.status,reason:result.reason||'',completedAt:Timestamp.now(),replyToken:FieldValue.delete(),groupId:FieldValue.delete()});
      tx.update(qRef,uncertain?{blocked:true,activeJob:FieldValue.delete(),blockedJob:id}:{activeJob:FieldValue.delete()});
    });
  }
  return{ingest,begin,pending,markSending,clearSending,markDelivered,finish};
}
module.exports={firebaseStore};
