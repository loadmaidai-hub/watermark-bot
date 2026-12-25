'use strict';
const {normalizeImage,queueScope,DEFAULT_TTL_MS}=require('../../functions/src/batch-core.cjs');
const {hash}=require('../../functions/src/security.cjs');
const {batchKey}=require('./smart-batch.cjs');
const DAY=86400000,MAX_PENDING=100,MAX_ARCHIVE_IMAGES=10;
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
const indexId=(group,id)=>hash(JSON.stringify(['watermark-image-v1',group,id]));

const archiveId=(group,scope,key)=>hash(JSON.stringify(['watermark-photo-set-v1',group,scope,key]));
const tooLarge=()=>{const e=new Error('Archived image set exceeds limit');e.code='WM_SET_TOO_LARGE';return e;};

function smartStore(db,baseStore,Timestamp){
  Timestamp=Timestamp||require('firebase-admin/firestore').Timestamp;
  const jobs=db.collection('watermark_jobs'),queues=db.collection('watermark_queues'),events=db.collection('watermark_events'),index=db.collection('watermark_image_index'),archives=db.collection('watermark_photo_sets');
  const expiry=now=>Timestamp.fromMillis(now+DAY);
  async function ingest(event,allowedGroup,now=Date.now()){
    const rawScope=queueScope(event,allowedGroup);
    if(!rawScope||event.type!=='message')return null;
    const actorScope=hash(rawScope),message=event.message||{},image=normalizeImage(event,allowedGroup);
    const command=message.type==='text'?String(message.text||'').trim().toLowerCase():'';
    if(!image&&!/^\/[a-z0-9_-]{1,30}$/.test(command))return null;
    const cutoff=Number(event.timestamp);
    if(!Number.isFinite(cutoff)||cutoff<now-DEFAULT_TTL_MS||cutoff>now+60_000)return null;
    if(!event.webhookEventId&&!message.id)return null;
    const id=hash(event.webhookEventId||('message:'+message.id)),eRef=events.doc(id),jobRef=jobs.doc(id);
    const reply=text=>({replyToken:event.replyToken,text});
    const quoted=command!=='/cancel'&&command!=='/help'&&!image&&message.quotedMessageId!==undefined;
    return db.runTransaction(async tx=>{
      // Resolve a quoted image only through a group-scoped index; all reads precede writes.
      const ed=await tx.get(eRef);
      if(ed.exists)return null;
      let scope=actorScope,target=null,archive=null;
      if(quoted){
        if(!validId(message.quotedMessageId)){
          tx.set(eRef,{expireAt:expiry(now)});
          return reply('กรุณา Reply ที่รูปภาพโดยตรง แล้วพิมพ์คำสั่งใส่ลายน้ำ');
        }
        const lookup=(await tx.get(index.doc(indexId(allowedGroup,message.quotedMessageId)))).data();
        if(!lookup||typeof lookup.scope!=='string'||!/^[a-f0-9]{64}$/.test(lookup.scope)||
          !Number.isFinite(lookup.timestamp)||lookup.timestamp>cutoff||
          typeof lookup.key!=='string'||(!lookup.archiveId&&lookup.timestamp<now-DEFAULT_TTL_MS)){
          tx.set(eRef,{expireAt:expiry(now)});
          return reply('ไม่พบภาพที่ Reply หรือภาพหมดอายุ กรุณาส่งภาพใหม่แล้ว Reply ที่รูป');
        }
        scope=lookup.scope;
        target={messageId:message.quotedMessageId,key:lookup.key};
        if(lookup.archiveId){
          const expected=archiveId(allowedGroup,scope,target.key);
          const saved=lookup.archiveId===expected?(await tx.get(archives.doc(expected))).data():null;
          if(!saved||saved.scope!==scope||saved.key!==target.key||(!saved.oversized&&!saved.entries?.some(e=>e.scope===scope&&e.id===target.messageId&&batchKey(e)===target.key&&e.timestamp<=cutoff))){
            tx.set(eRef,{expireAt:expiry(now)});
            return reply('ไม่พบภาพที่ Reply กรุณาส่งภาพใหม่แล้ว Reply ที่รูป');
          }
          if(saved.oversized){
            tx.set(eRef,{expireAt:expiry(now)});
            return reply('จำนวนภาพเกิน 10 ภาพ กรุณาแบ่งเป็นชุดเล็กลง');
          }
          archive=expected;
        }
      }
      const qRef=queues.doc(scope),qd=await tx.get(qRef),state=qd.data()||{};
      // Read the archive before any transaction writes. It survives queue cleanup.
      const key=image&&batchKey(image);
      const aRef=image&&validId(image.id)?archives.doc(archiveId(allowedGroup,scope,key)):null;
      const previous=aRef?(await tx.get(aRef)).data():null;
      const oldIndex=aRef?(await tx.get(index.doc(indexId(allowedGroup,image.id)))).data():null;
      const pending=(state.pending||[]).filter(e=>Number.isFinite(e.timestamp)&&e.timestamp>=now-DEFAULT_TTL_MS);
      const saveQ=patch=>tx.set(qRef,{...patch,expireAt:expiry(now),updatedAt:Timestamp.fromMillis(now)},{merge:true});
      tx.set(eRef,{expireAt:expiry(now)});
      if(image){
        if(!aRef||oldIndex?.archiveId)return null;
        const entry={...image,scope};
        const entries=previous?.entries||[];
        const alreadyArchived=entries.some(e=>e.id===image.id);
        const oversized=!!previous?.oversized||image.total>MAX_ARCHIVE_IMAGES||(!alreadyArchived&&entries.length>=MAX_ARCHIVE_IMAGES);
        // Only bounded, group/sender-scoped image metadata. No original bytes or expiry.
        if(!alreadyArchived&&!oversized)entries.push(entry);
        if(!alreadyArchived||oversized!==!!previous?.oversized)tx.set(aRef,{scope,key,entries,oversized});
        tx.set(index.doc(indexId(allowedGroup,image.id)),{scope,key,timestamp:image.timestamp,archiveId:aRef.id});
        // Replayed old image events must not reinsert an already consumed image.
        if(alreadyArchived||pending.some(e=>e.id===image.id))return null;
        if(pending.length>=MAX_PENDING){saveQ({pending,overflow:true});return null;}
        pending.push(entry);
        saveQ({pending});
        return null;
      }
      if(command==='/help'){
        return reply('Reply ที่รูปในชุดที่ต้องการ แล้วพิมพ์ /bpk /bsi /dbk /bdms3h /bdms4h /cancer (สูงสุด 10 ภาพต่อชุด) Reply รูปเดิมเพื่อเปลี่ยนลายน้ำได้ หาก LINE ยังเก็บภาพต้นฉบับอยู่ หากมีชุดเดียวที่ส่งภายใน 10 นาทีสามารถพิมพ์คำสั่งตรง ๆ ได้');
      }
      if(command==='/cancel'){
        if(state.blocked||state.activeJob)return reply('มีชุดภาพกำลังประมวลผลหรือรอผู้ดูแลตรวจสอบ');
        saveQ({pending:[],overflow:false});
        return reply('ล้างชุดภาพของคุณที่รอคำสั่งเรียบร้อย ยังสามารถ Reply รูปเดิมโดยตรงได้');
      }
      // An authorized member can select another member's image in this same group.
      // Legacy indexes still require a pending anchor; archived quotes were verified above.
      if(target&&!archive&&!pending.some(e=>e.scope===scope&&e.id===target.messageId&&batchKey(e)===target.key&&e.timestamp<=cutoff)){
        return reply('ภาพนี้ถูกประมวลผลแล้ว ถูกยกเลิก หรือหมดอายุ กรุณาเลือกชุดภาพใหม่');
      }
      if(state.blocked)return reply('ระบบกำลังรอผู้ดูแลตรวจสอบการส่งภาพชุดก่อน');
      if(state.activeJob)return reply('กำลังประมวลผลชุดก่อน กรุณารอสักครู่แล้ว Reply ชุดที่ต้องการอีกครั้ง');
      if(state.overflow&&!target)return reply('จำนวนภาพรอคำสั่งเกินขีดจำกัด กรุณา Reply ที่ชุดรูปโดยตรง หรือ /cancel เพื่อล้างภาพของคุณ');
      if(!event.replyToken)return null;
      const job={id,scope,groupId:allowedGroup,command,cutoff,receivedAt:now,replyToken:event.replyToken,status:'queued',expireAt:expiry(now),createdAt:Timestamp.fromMillis(now)};
      if(target)job.photoTarget=target;
      if(archive)job.photoArchiveId=archive;
      tx.set(jobRef,job);
      saveQ({pending,activeJob:id});
      return null;
    });
  }
  async function pending(scope,job){
    if(!job?.photoArchiveId)return baseStore.pending(scope);
    const target=job.photoTarget;
    if(!target||scope!==job.scope||job.photoArchiveId!==archiveId(job.groupId,scope,target.key))return [];
    const saved=(await archives.doc(job.photoArchiveId).get()).data();
    if(!saved||saved.scope!==scope||saved.key!==target.key)return [];
    if(saved.oversized)throw tooLarge();
    // Reload each settling attempt; late image events may complete this exact set.
    return (saved.entries||[]).filter(e=>e.scope===scope&&batchKey(e)===target.key);
  }
  return {...baseStore,ingest,pending};
}
module.exports={smartStore,indexId,archiveId};
