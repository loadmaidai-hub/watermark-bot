import {getStore} from '@netlify/blobs';
import config from '../lib/config.cjs';
import blobs from '../lib/blob-adapter.cjs';

export default async function handler(req){
  try{
    return await blobs.imageResponse(req,getStore({name:blobs.RESULT_STORE,consistency:'strong'}),config.secret(process.env,'WM_IMAGE_SECRET',32));
  }catch{
    return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  }
}
