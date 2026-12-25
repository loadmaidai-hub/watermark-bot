import {getStore} from '@netlify/blobs';
import sharp from 'sharp';
import config from '../lib/config.cjs';
import firestoreLib from '../lib/firestore.cjs';
import blobs from '../lib/blob-adapter.cjs';
import storeLib from '../../functions/src/firebase-store.cjs';
import lineLib from '../../functions/src/line.cjs';
import presetLib from '../../functions/src/presets.cjs';
import jobLib from '../../functions/src/job-runner.cjs';
import imageLib from '../../functions/src/watermark.cjs';
import galleryLib from '../lib/gallery.cjs';
import smartBatchLib from '../lib/smart-batch.cjs';
import smartStoreLib from '../lib/smart-store.cjs';
import fastPipeline from '../lib/fast-pipeline.cjs';

const {secret,origin,verifyDispatch}=config;
const {firestore}=firestoreLib;
const {blobAdapter,ASSET_STORE,RESULT_STORE}=blobs;
const {firebaseStore}=storeLib;
const {lineClient}=lineLib;
const {resolvePreset}=presetLib;
const {runJob}=jobLib;
const {markImage}=imageLib;

export default async function handler(req){
  if(req.method!=='POST')return new Response('Method not allowed',{status:405});
  try{
    const raw=await req.text(),id=verifyDispatch(raw,req.headers.get('x-wm-signature'),secret(process.env,'WM_INTERNAL_SECRET',32));
    if(!id)return new Response('Unauthorized',{status:401});
    if(process.env.WM_DISCOVERY_MODE==='true')return new Response('Disabled',{status:503});
    const db=firestore(),store=smartStoreLib.smartStore(db,firebaseStore(db)),doc=(await db.collection('watermark_jobs').doc(id).get()).data();
    if(!doc||doc.status!=='queued'||doc.groupId!==secret(process.env,'LINE_ALLOWED_GROUP_ID'))return new Response('OK');
    const job={...doc,id};
    if(Date.now()-job.receivedAt>=fastPipeline.START_MS){
      if(await store.begin(id))await store.finish(id,{status:'failed',reason:'reply-window-expired',scope:job.scope,delivered:[]});
      return new Response('OK');
    }
    sharp.cache({memory:64,files:0,items:64});
    sharp.concurrency(1);
    const adapter=blobAdapter(getStore({name:ASSET_STORE,consistency:'strong'}),getStore({name:RESULT_STORE,consistency:'strong'}),{base:origin(process.env),secret:secret(process.env,'WM_IMAGE_SECRET',32)});
    const line=lineClient(secret(process.env,'LINE_CHANNEL_ACCESS_TOKEN'),{timeoutMs:8000,maxBytes:25*1024*1024});
    const galleryLine=galleryLib.withGalleryReplies(line,{base:origin(process.env),secret:secret(process.env,'WM_IMAGE_SECRET',32),label:job.command.slice(1).toUpperCase()});
    const pipeline=fastPipeline.createImagePipeline({adapter,line,markImage,log:message=>console.warn(message)});
    const loadPreset=async presetId=>{
      if(!/^[a-z0-9_-]{1,30}$/.test(presetId))return null;
      const d=await db.collection('watermark_presets').doc(presetId).get();
      return resolvePreset(presetId,d.exists?d.data():null);
    };
    const result=await runJob(job,{
      processBatch:fastPipeline.mapTwoOrdered,
      selectForJob:smartBatchLib.selectSmartBatch,
      planForJob:galleryLib.planGalleryDelivery,
      store,line:galleryLine,loadPreset,allowPush:false,replyBudgetMs:fastPipeline.REPLY_MS,
      settleMs:1400,maxSettleMs:4400,maxImages:galleryLib.MAX_GALLERY_IMAGES,
      processImage:pipeline.processImage
    });
    const timing=pipeline.stats;
    console.info('Watermark batch status='+result.status+' reason='+(result.reason||'none')+' delivered='+(result.delivered?.length||0)+' processed='+timing.completed+' elapsedMs='+(Date.now()-job.receivedAt)+' downloadMs='+timing.downloadMs+' renderMs='+timing.renderMs+' saveMs='+timing.saveMs);
    return new Response('OK');
  }catch{
    // Netlify may retry a background invocation. Transactional begin prevents duplicate delivery.
    console.error('Watermark background job failed; review Firestore state');
    return new Response('Temporary failure',{status:500});
  }
}
