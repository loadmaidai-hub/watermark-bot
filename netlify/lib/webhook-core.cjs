'use strict';
const {verifySignature,hash}=require('../../functions/src/security.cjs');
const {queueScope}=require('../../functions/src/batch-core.cjs');

function isCommand(event,allowed){
  return !!queueScope(event,allowed)&&event.type==='message'&&event.message?.type==='text'&&/^\/[a-z0-9_-]{1,30}$/.test(String(event.message.text||'').trim().toLowerCase())&&!!(event.webhookEventId||event.message.id);
}
function jobId(event){return hash(event.webhookEventId||('message:'+event.message.id));}
function parseWebhook(raw,sig,secret){
  if(!verifySignature(raw,sig,secret))return {status:401};
  try{
    const parsed=JSON.parse(raw.toString('utf8'));
    if(!Array.isArray(parsed.events)||parsed.events.length>1000)return{status:400};
    return {status:200,events:parsed.events};
  }catch{return{status:400};}
}
async function ingestWebhook(events,{store,allowed,line,findQueuedJob,dispatch}){
  const rank=e=>e?.message?.type==='image'?0:1;
  const ordered=[...events].filter(e=>e&&typeof e==='object').sort((a,b)=>(Number(a.timestamp)||0)-(Number(b.timestamp)||0)||rank(a)-rank(b));
  const ids=new Set();
  for(const event of ordered){
    const reply=await store.ingest(event,allowed);
    if(reply?.replyToken){try{await line.reply(reply.replyToken,[{type:'text',text:reply.text}]);}catch{/* control reply only */}}
    if(isCommand(event,allowed))ids.add(jobId(event));
  }
  // Redelivery may find an already-created but still queued job. Durable begin prevents duplicate processing.
  for(const id of ids){if(await findQueuedJob(id))await dispatch(id);}
}
module.exports={parseWebhook,ingestWebhook,isCommand,jobId};
