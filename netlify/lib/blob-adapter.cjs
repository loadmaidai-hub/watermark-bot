'use strict';
const {randomUUID}=require('node:crypto');
const {mac,equalMac}=require('./config.cjs');
const MAX_LOGO=15_000_000, MAX_IMAGE=10_000_000, MAX_PREVIEW=1_000_000, TTL=6*60*60*1000;
const RESULT_STORE='watermark-results', ASSET_STORE='watermark-assets';
const KEY_RE=/^results\/(\d{13})\/([a-f0-9-]{36})\/(original|preview)\.jpg$/;
function signedUrl(base,key,expires,secret){
  if(!KEY_RE.test(key)||!Number.isSafeInteger(expires))throw Error('Invalid result key');
  const u=new URL('/.netlify/functions/watermark-image',base);
  u.searchParams.set('key',key);u.searchParams.set('e',String(expires));
  u.searchParams.set('s',mac(secret,'image:'+key+':'+expires));
  return u.toString();
}
function verifyUrl(url,secret,now=Date.now()){
  const u=new URL(url),key=u.searchParams.get('key')||'',e=u.searchParams.get('e')||'',sig=u.searchParams.get('s')||'';
  const match=KEY_RE.exec(key),expires=Number(e);
  if(!match||!/^\d{13}$/.test(e)||Number(match[1])!==expires||!Number.isSafeInteger(expires)||expires<=now||expires>now+TTL+60_000)return null;
  if(!equalMac(mac(secret,'image:'+key+':'+expires),sig))return null;
  return {key,expires};
}
function validateLogo(path){
  return typeof path==='string'&&/^logos\/[A-Za-z0-9_.-]+\.(png|webp)$/i.test(path)&&!path.includes('..');
}
const bytes=buf=>new Uint8Array(buf).buffer;
function blobAdapter(assets,results,{base,secret,clock=()=>Date.now()}){
  async function getLogo(path){
    if(!validateLogo(path))throw Error('Invalid logo key');
    const data=await assets.get(path,{type:'arrayBuffer',consistency:'strong'});
    if(!data||data.byteLength===0||data.byteLength>MAX_LOGO)throw Error('Missing or oversized logo');
    return Buffer.from(data);
  }
  async function saveResult(jobId,images){
    if(!Buffer.isBuffer(images.original)||!Buffer.isBuffer(images.preview)||!images.original.length||!images.preview.length||images.original.length>MAX_IMAGE||images.preview.length>MAX_PREVIEW)throw Error('Invalid image result');
    const expires=clock()+TTL, prefix='results/'+expires+'/'+randomUUID()+'/';
    const orig=prefix+'original.jpg', prev=prefix+'preview.jpg';
    // No original input photo is saved; only expiring output and preview.
    try {
      const writes=await Promise.allSettled([results.set(orig,bytes(images.original),{metadata:{expires,size:images.original.length}}),results.set(prev,bytes(images.preview),{metadata:{expires,size:images.preview.length}})]);
      const failed=writes.find(x=>x.status==='rejected');if(failed)throw failed.reason;
      return {type:'image',originalContentUrl:signedUrl(base,orig,expires,secret),previewImageUrl:signedUrl(base,prev,expires,secret)};
    }catch(e){await Promise.allSettled([results.delete(orig),results.delete(prev)]);throw e;}
  }
  return{getLogo,saveResult};
}
async function imageResponse(req,results,secret,now=Date.now()){
  if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405});
  const auth=verifyUrl(req.url,secret,now);
  if(!auth)return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  const entry=await results.getWithMetadata(auth.key,{type:'stream',consistency:'strong'});
  const size=Number(entry?.metadata?.size),expires=Number(entry?.metadata?.expires);
  if(!entry||!entry.data||!Number.isSafeInteger(size)||size<=0||size>MAX_IMAGE||expires!==auth.expires)return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  const headers={'Content-Type':'image/jpeg','Content-Length':String(size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  if(req.method==='HEAD'){await entry.data.cancel().catch(()=>{});return new Response(null,{headers});}
  return new Response(entry.data,{headers});
}
async function purgeResults(results,{now=Date.now(),max=200}={}){
  let removed=0;
  for await(const page of results.list({prefix:'results/',paginate:true})){
    for(const blob of page.blobs||[]){
      const m=KEY_RE.exec(blob.key);
      if(m&&Number(m[1])<=now){await results.delete(blob.key);if(++removed>=max)return removed;}
    }
  }
  return removed;
}
module.exports={blobAdapter,imageResponse,verifyUrl,signedUrl,purgeResults,ASSET_STORE,RESULT_STORE,TTL};
