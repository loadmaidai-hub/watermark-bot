'use strict';
const {verifyGallery,galleryUrl}=require('./gallery.cjs');
const {buildZip}=require('./gallery-zip.cjs');

// Netlify streaming responses are limited to 20 MB. Leave room for overhead
// and keep the old browser-based ZIP option for large sets, without resizing.
const DIRECT_ZIP_MAX_BYTES=19_000_000;
const MAX_IMAGE_BYTES=10_000_000;
const COMMON={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const filename=i=>'watermark-'+String(i+1).padStart(2,'0')+'.jpg';
const zipLength=(sizes)=>22+sizes.reduce((sum,size,i)=>sum+size+76+2*filename(i).length,0);
const reply=(text,status,extra={})=>new Response(text,{status,headers:{...COMMON,...extra}});
const cancelAll=async rows=>Promise.allSettled(rows.map(async row=>{
  if(row?.data&&!row.data.locked)await row.data.cancel();
}));
async function readExact(stream,size){
  const result=new Uint8Array(size),reader=stream.getReader();
  let offset=0;
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)break;
      if(!(value instanceof Uint8Array)||offset+value.byteLength>size)throw Error('Invalid blob bytes');
      result.set(value,offset);offset+=value.byteLength;
    }
    if(offset!==size)throw Error('Incomplete blob');
    return result;
  }catch(e){
    await reader.cancel().catch(()=>{});
    throw e;
  }finally{reader.releaseLock();}
}
async function directZipResponse(req,results,{base,secret,now=Date.now()}){
  if(req.method!=='GET'&&req.method!=='HEAD')return reply('Method not allowed',405,{Allow:'GET, HEAD'});
  // Reuse the same signed list and expiry as the existing gallery. Never accept
  // arbitrary blob keys or remote URLs. Every item must be present before download.
  const entries=verifyGallery(req.url,secret,now);
  if(!entries)return reply('Not found or expired',404);
  const rows=[];
  try{
    const fetched=await Promise.allSettled(entries.map(async ([expires,id])=>
      results.getWithMetadata('results/'+expires+'/'+id+'/original.jpg',{type:'stream',consistency:'strong'})));
    for(const r of fetched)rows.push(r.status==='fulfilled'?r.value:null);
    if(fetched.some(r=>r.status==='rejected'))return reply('Download temporarily unavailable. Please retry.',503);
    const sizes=rows.map(r=>r?.metadata?.size);
    if(rows.some((r,i)=>!r?.data||typeof r.data.getReader!=='function'||
      !Number.isSafeInteger(sizes[i])||sizes[i]<=0||sizes[i]>MAX_IMAGE_BYTES||
      r.metadata.expires!==entries[i][0]))return reply('Not found or expired',404);
    const length=zipLength(sizes);
    if(length>DIRECT_ZIP_MAX_BYTES){
      const fallback=new URL(galleryUrl(entries,base,secret,now));
      fallback.searchParams.set('large','1');
      return reply(null,303,{Location:fallback.toString()});
    }
    const headers={...COMMON,'Content-Type':'application/zip',
      'Content-Disposition':'attachment; filename="watermark-images.zip"','Content-Length':String(length)};
    if(req.method==='HEAD')return new Response(null,{status:200,headers});
    const data=await Promise.allSettled(rows.map((row,i)=>readExact(row.data,sizes[i])));
    if(data.some(r=>r.status==='rejected'))return reply('Download temporarily unavailable. Please retry.',503);
    const zip=buildZip(data.map((r,i)=>({name:filename(i),data:r.value})));
    if(zip.size!==length||zip.size>DIRECT_ZIP_MAX_BYTES)throw Error('Invalid ZIP size');
    // Return a stream (not a buffered binary response with the lower 6 MB ceiling).
    return new Response(zip.stream(),{status:200,headers});
  }catch{return reply('Download temporarily unavailable. Please retry.',503);}
  finally{await cancelAll(rows);}
}
module.exports={DIRECT_ZIP_MAX_BYTES,directZipResponse};
