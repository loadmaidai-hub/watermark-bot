'use strict';
const sharp=require('sharp'),Engine=require('./watermark-engine.cjs');
const MAX_INPUT_PIXELS=40_000_000,MAX_OVERLAY_PIXELS=60_000_000,MAX_IMAGE=10_000_000,MAX_PREVIEW=1_000_000;
// Normal output retains quality 95 and original dimensions. Standard libjpeg
// avoids MozJPEG's expensive trellis/scan optimizations on large photo batches.
const jpegOptions=quality=>({quality,mozjpeg:false,optimiseCoding:true,quantisationTable:3});
async function encodeWithinLimit(pipe,W,H,maxBytes=MAX_IMAGE){
  let original;
  // Re-encode directly from the composited source, rather than repeatedly
  // compressing a previously encoded JPEG. Only fall back when LINE's cap requires it.
  for(const quality of [95,90,82,72]){
    original=await pipe.clone().jpeg(jpegOptions(quality)).toBuffer();
    if(original.length<=maxBytes)return original;
  }
  let maxSide=Math.max(W,H);
  while(original.length>maxBytes&&maxSide>1600){
    maxSide=Math.floor(maxSide*.8);
    // Keep the same final fallback as before for unusually large source images.
    original=await sharp(original).resize({width:maxSide,height:maxSide,fit:'inside',withoutEnlargement:true}).jpeg(jpegOptions(85)).toBuffer();
  }
  if(original.length>maxBytes)throw Error('Output exceeds LINE image limit');
  return original;
}
async function markImage(photo,logo,p){
  const meta=await sharp(photo,{limitInputPixels:MAX_INPUT_PIXELS}).metadata();
  if(!meta.width||!meta.height||!['jpeg','png','webp','heif'].includes(meta.format)||meta.pages>1)throw Error('Unsupported or animated image');
  const rotated=[5,6,7,8].includes(meta.orientation);
  const W=rotated?meta.height:meta.width,H=rotated?meta.width:meta.height;
  const lm=await sharp(logo,{limitInputPixels:MAX_INPUT_PIXELS}).metadata();
  if(!lm.width||!lm.height||!['png','webp'].includes(lm.format)||!lm.hasAlpha||lm.pages>1)throw Error('Logo must be transparent PNG/WebP');
  const g=Engine.geometry(W,H,lm.width,lm.height,p);
  const w=Math.max(1,Math.round(g.width)),h=Math.max(1,Math.round(g.height)),x=Math.round(g.x),y=Math.round(g.y);
  if(w*h>MAX_OVERLAY_PIXELS)throw Error('Watermark exceeds safe pixel limit');
  const l=Math.max(0,x),t=Math.max(0,y),r=Math.min(W,x+w),b=Math.min(H,y+h);
  const overlays=[];
  if(r>l&&b>t&&g.alpha>0){
    let overlay=await sharp(logo).resize(w,h,{fit:'fill'}).ensureAlpha().extract({left:l-x,top:t-y,width:r-l,height:b-t}).toColourspace('srgb').png().toBuffer();
    if(g.alpha<1){const raw=await sharp(overlay).ensureAlpha().raw().toBuffer({resolveWithObject:true});for(let i=3;i<raw.data.length;i+=4)raw.data[i]=Math.round(raw.data[i]*g.alpha);overlay=await sharp(raw.data,{raw:{width:raw.info.width,height:raw.info.height,channels:4}}).png().toBuffer();}
    overlays.push({input:overlay,left:l,top:t,blend:'over'});
  }
  let pipe=sharp(photo,{limitInputPixels:MAX_INPUT_PIXELS}).rotate();
  if(overlays.length)pipe=pipe.composite(overlays);
  const original=await encodeWithinLimit(pipe.flatten({background:'#ffffff'}).toColourspace('srgb'),W,H);
  let preview=await sharp(original).resize({width:640,height:640,fit:'inside',withoutEnlargement:true}).jpeg({quality:80}).toBuffer();
  if(preview.length>MAX_PREVIEW)preview=await sharp(original).resize({width:400,height:400,fit:'inside',withoutEnlargement:true}).jpeg({quality:65}).toBuffer();
  if(preview.length>MAX_PREVIEW)throw Error('Preview exceeds LINE limit');
  return {original,preview};
}
module.exports={markImage,MAX_IMAGE,MAX_PREVIEW,encodeWithinLimit};
