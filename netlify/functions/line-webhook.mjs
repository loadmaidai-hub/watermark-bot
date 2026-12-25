import config from '../lib/config.cjs';
import firestoreLib from '../lib/firestore.cjs';
import webhook from '../lib/webhook-core.cjs';
import storeLib from '../../functions/src/firebase-store.cjs';
import smartStoreLib from '../lib/smart-store.cjs';
import lineLib from '../../functions/src/line.cjs';

const {secret,origin,dispatchBody}=config;
const {firestore}=firestoreLib;
const {parseWebhook,ingestWebhook}=webhook;
const {firebaseStore}=storeLib;
const {lineClient}=lineLib;
const respond=(text,status=200)=>new Response(text,{status,headers:{'Cache-Control':'no-store'}});

export default async function handler(req){
  if(req.method!=='POST')return respond('Method not allowed',405);
  try{
    const raw=Buffer.from(await req.arrayBuffer());
    if(raw.length>1_000_000)return respond('Payload too large',413);
    const parsed=parseWebhook(raw,req.headers.get('x-line-signature'),secret(process.env,'LINE_CHANNEL_SECRET'));
    if(parsed.status!==200)return respond('Invalid webhook',parsed.status);
    if(!parsed.events.length)return respond('OK');
    if(process.env.WM_DISCOVERY_MODE==='true'){
      // Temporary setup mode: never download/handle images or commands.
      for(const e of parsed.events)if((e?.type==='join'||(e?.type==='message'&&e.message?.type==='text'&&e.message.text.trim().toLowerCase()==='/groupid'))&&e.source?.type==='group'&&/^C[0-9a-f]{32}$/i.test(e.source.groupId||''))console.info('Watermark setup group ID:',e.source.groupId);
      return respond('OK');
    }
    const allowed=secret(process.env,'LINE_ALLOWED_GROUP_ID');
    if(!/^C[0-9a-f]{32}$/i.test(allowed))return respond('Bot not configured',503);
    const db=firestore(),store=smartStoreLib.smartStore(db,firebaseStore(db)),line=lineClient(secret(process.env,'LINE_CHANNEL_ACCESS_TOKEN'));
    const base=origin(process.env),internalKey=secret(process.env,'WM_INTERNAL_SECRET',32);
    await ingestWebhook(parsed.events,{
      store,allowed,line,
      findQueuedJob:async id=>(await db.collection('watermark_jobs').doc(id).get()).data()?.status==='queued',
      dispatch:async id=>{
        const {body,signature}=dispatchBody(id,internalKey);
        const r=await fetch(base+'/.netlify/functions/process-job-background',{method:'POST',headers:{'Content-Type':'application/json','X-WM-Signature':signature},body,signal:AbortSignal.timeout(8000),redirect:'error'});
        if(r.status!==202)throw Error('Job dispatch was not accepted');
      }
    });
    return respond('OK');
  }catch{console.error('Watermark webhook failed (no request data logged)');return respond('Temporary failure',500);}
}
