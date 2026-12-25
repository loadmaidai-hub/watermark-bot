'use strict';
// Firestore TTL deletes require billing. Explicit bounded cleanup uses ordinary Spark deletes.
async function purgeFirestore(db,{now=Date.now(),max=150}={}){
  const {Timestamp,FieldValue}=require('firebase-admin/firestore');
  const jobs=db.collection('watermark_jobs'),queues=db.collection('watermark_queues');
  const active=await jobs.where('status','in',['queued','running']).limit(max).get();
  for(const doc of active.docs){
    const preliminary=doc.data();
    if(!Number.isFinite(preliminary.receivedAt)||preliminary.receivedAt>now-20*60*1000)continue;
    await db.runTransaction(async tx=>{
      const j=(await tx.get(doc.ref)).data();
      if(!j||!['queued','running'].includes(j.status)||j.receivedAt>now-20*60*1000)return;
      const qRef=queues.doc(j.scope),q=(await tx.get(qRef)).data();
      const uncertain=!!j.activeAttempt;
      tx.update(doc.ref,{status:uncertain?'uncertain':'failed',reason:'stale-job',replyToken:FieldValue.delete(),groupId:FieldValue.delete(),completedAt:Timestamp.fromMillis(now)});
      if(q?.activeJob===doc.id)tx.update(qRef,uncertain?{activeJob:FieldValue.delete(),blocked:true,blockedJob:doc.id}:{activeJob:FieldValue.delete()});
    });
  }
  let count=0;
  for(const name of ['watermark_events','watermark_jobs','watermark_queues','watermark_image_index']){
    const expired=await db.collection(name).where('expireAt','<=',Timestamp.fromMillis(now)).limit(max).get();
    if(expired.empty)continue;
    const batch=db.batch();
    for(const doc of expired.docs){
      const data=doc.data();
      if(name==='watermark_jobs'&&['queued','running'].includes(data.status))continue;
      if(name==='watermark_queues'&&data.activeJob)continue;
      batch.delete(doc.ref,{lastUpdateTime:doc.updateTime});count++;
    }
    await batch.commit();
  }
  return count;
}
module.exports={purgeFirestore};
