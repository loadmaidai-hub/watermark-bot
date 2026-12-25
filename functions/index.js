'use strict';
const {onRequest}=require('firebase-functions/v2/https');
const {onDocumentCreated}=require('firebase-functions/v2/firestore');
const {defineSecret,defineBoolean,defineString}=require('firebase-functions/params');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {getStorage}=require('firebase-admin/storage');
const {verifySignature}=require('./src/security.cjs');
const {firebaseStore}=require('./src/firebase-store.cjs');
const {lineClient}=require('./src/line.cjs');
const {resolvePreset}=require('./src/presets.cjs');
const {runJob}=require('./src/job-runner.cjs');
const {markImage}=require('./src/watermark.cjs');
const {storageAdapter}=require('./src/storage.cjs');
initializeApp();
const db=getFirestore(),store=firebaseStore(db),REGION='asia-southeast1';
const LINE_SECRET=defineSecret('LINE_CHANNEL_SECRET'),LINE_TOKEN=defineSecret('LINE_CHANNEL_ACCESS_TOKEN'),GROUP=defineSecret('LINE_ALLOWED_GROUP_ID');
const ALLOW_PUSH=defineBoolean('WM_ALLOW_PUSH',{default:true});
const DISCOVERY=defineBoolean('WM_DISCOVERY_MODE',{default:false});
const BUCKET=defineString('WM_STORAGE_BUCKET',{default:''});
const MARK_REGION=REGION;
// This public HTTPS endpoint authenticates every webhook by its signature. No chat content is logged.
exports.lineWebhook=onRequest({region:REGION,secrets:[LINE_SECRET,LINE_TOKEN,GROUP],maxInstances:2,memory:'256MiB',timeoutSeconds:30,invoker:'public'},async(req,res)=>{
  if(req.method!=='POST')return res.status(405).send('Method not allowed');
  if(!verifySignature(req.rawBody,req.get('x-line-signature'),LINE_SECRET.value()))return res.status(401).send('Invalid signature');
  const incoming=req.body?.events;
  if(!Array.isArray(incoming)||incoming.length>1000)return res.status(400).send('Invalid payload');
  try{
    if(DISCOVERY.value()){
      // Temporary private setup mode: ignore ALL images and commands. Log only JOIN group ID for administrator.
      for(const e of incoming)if(e?.type==='join'&&e.source?.type==='group'&&e.source.groupId)console.info('Watermark setup: group ID',e.source.groupId);
      return res.status(200).send('OK');
    }
    const line=lineClient(LINE_TOKEN.value()),allowed=GROUP.value().trim();
    if(!allowed)return res.status(503).send('Not configured');
    const rank=e=>e.message?.type==='image'?0:1;
    const ordered=[...incoming].sort((a,b)=>(Number(a.timestamp)||0)-(Number(b.timestamp)||0)||rank(a)-rank(b));
    for(const e of ordered){const response=await store.ingest(e,allowed);if(response?.replyToken){try{await line.reply(response.replyToken,[{type:'text',text:response.text}]);}catch{/* optional control response; do not expose raw errors */}}}
    return res.status(200).send('OK');
  }catch{console.error('Watermark webhook transaction failed');return res.status(500).send('Temporary failure');}
});
exports.processWatermarkJob=onDocumentCreated({document:'watermark_jobs/{id}',region:MARK_REGION,secrets:[LINE_TOKEN],memory:'1GiB',timeoutSeconds:540,maxInstances:2,concurrency:1,retry:false},async event=>{
  const data=event.data?.data();if(!data)return;
  const bucket=BUCKET.value()?getStorage().bucket(BUCKET.value()):getStorage().bucket(),assets=storageAdapter(bucket),line=lineClient(LINE_TOKEN.value()),cache=new Map();
  const loadPreset=async id=>{const d=await db.collection('watermark_presets').doc(id).get();return resolvePreset(id,d.exists?d.data():null);};
  const processImage=async(item,p,job)=>{if(!cache.has(p.assetPath))cache.set(p.assetPath,await assets.getLogo(p.assetPath));const photo=await line.getImage(item.id),result=await markImage(photo,cache.get(p.assetPath),p);return assets.saveResult(job.id,result);};
  try{await runJob({...data,id:event.params.id},{store,line,loadPreset,processImage,allowPush:ALLOW_PUSH.value()});}
  catch{console.error('Watermark job failed; check job state before operator retry');}
});
