import cfg from '../lib/config.cjs';
import gallery from '../lib/gallery.cjs';

export default async function handler(req){
  try{
    return gallery.galleryResponse(req,{base:cfg.origin(process.env),secret:cfg.secret(process.env,'WM_IMAGE_SECRET',32)});
  }catch{
    return new Response('Not found or expired',{status:404,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  }
}
