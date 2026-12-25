import {getStore} from '@netlify/blobs';
import config from '../lib/config.cjs';
import blobs from '../lib/blob-adapter.cjs';
import zip from '../lib/direct-zip.cjs';

export default async function handler(req){
  try{
    return await zip.directZipResponse(req,getStore({name:blobs.RESULT_STORE,consistency:'strong'}),{
      base:config.origin(process.env),secret:config.secret(process.env,'WM_IMAGE_SECRET',32)
    });
  }catch{
    return new Response('Download temporarily unavailable. Please retry.',{status:503,
      headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});
  }
}
