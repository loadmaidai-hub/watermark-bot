import {getStore} from '@netlify/blobs';
import blobs from '../lib/blob-adapter.cjs';
import firestoreLib from '../lib/firestore.cjs';
import cleanup from '../lib/cleanup.cjs';

export const config={schedule:'17 * * * *'};
export default async function handler(){
  // Scheduled-only maintenance; no image or message details logged.
  try{
    const removed=await blobs.purgeResults(getStore({name:blobs.RESULT_STORE,consistency:'strong'}),{max:100});
    const docs=await cleanup.purgeFirestore(firestoreLib.firestore(),{max:80});
    console.info('Watermark cleanup counts:',removed,docs);
    return new Response('OK');
  }catch{console.error('Watermark cleanup failed');return new Response('Temporary failure',{status:500});}
}
