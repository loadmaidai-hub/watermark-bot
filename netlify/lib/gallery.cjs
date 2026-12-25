'use strict';
const {randomBytes}=require('node:crypto');
const {mac,equalMac}=require('./config.cjs');
const {signedUrl,verifyUrl,TTL}=require('./blob-adapter.cjs');
const clientScript=require('./gallery-client.cjs');
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const RESULT=/^results\/(\d{13})\/([a-f0-9-]{36})\/(original|preview)\.jpg$/;
const IMAGE_PATH='/.netlify/functions/watermark-image';
const GALLERY_PATH='/.netlify/functions/watermark-gallery';
const MAX_GALLERY_IMAGES=10;

function assertEntries(entries,now){
  if(!Array.isArray(entries)||entries.length<2||entries.length>MAX_GALLERY_IMAGES)throw Error('Invalid gallery count');
  const ids=new Set();
  for(const item of entries){
    if(!Array.isArray(item)||item.length!==2)throw Error('Invalid gallery entry');
    const [expires,id]=item;
    if(!Number.isSafeInteger(expires)||!/^\d{13}$/.test(String(expires))||expires<=now||expires>now+TTL+60_000||
      typeof id!=='string'||!ID.test(id)||ids.has(id))throw Error('Invalid gallery entry');
    ids.add(id);
  }
  return entries;
}
function entryFromMessage(msg,{base,secret,now}){
  if(!msg||msg.type!=='image')throw Error('Invalid image message');
  const original=new URL(msg.originalContentUrl),preview=new URL(msg.previewImageUrl);
  for(const u of [original,preview]){
    if(u.origin!==base||u.pathname!==IMAGE_PATH||u.username||u.password||u.hash)throw Error('Invalid image URL');
  }
  const o=verifyUrl(original,secret,now),p=verifyUrl(preview,secret,now);
  if(!o||!p)throw Error('Invalid image signature');
  const a=RESULT.exec(o.key),b=RESULT.exec(p.key);
  if(!a||!b||a[1]!==b[1]||a[2]!==b[2]||a[3]!=='original'||b[3]!=='preview')throw Error('Invalid image pair');
  return [o.expires,a[2]];
}
function galleryUrl(entries,base,secret,now=Date.now()){
  assertEntries(entries,now);
  const token=Buffer.from(JSON.stringify(entries)).toString('base64url');
  const u=new URL(GALLERY_PATH,base);
  u.searchParams.set('g',token);
  u.searchParams.set('s',mac(secret,'gallery:v1:'+token));
  if(u.toString().length>1000)throw Error('Gallery URL exceeds LINE URI limit');
  return u.toString();
}
function directZipUrl(entries,base,secret,now=Date.now()){
  const u=new URL(galleryUrl(entries,base,secret,now));
  u.pathname='/.netlify/functions/watermark-zip';
  // Download through the device browser rather than an intermediate HTML page.
  u.searchParams.set('openExternalBrowser','1');
  if(u.toString().length>1000)throw Error('ZIP URL exceeds LINE URI limit');
  return u.toString();
}
function verifyGallery(url,secret,now=Date.now()){
  try{
    const u=new URL(url),token=u.searchParams.get('g'),sig=u.searchParams.get('s');
    if(u.searchParams.getAll('g').length!==1||u.searchParams.getAll('s').length!==1||
       !token||token.length>800||!/^[a-zA-Z0-9_-]+$/.test(token)||
       !equalMac(mac(secret,'gallery:v1:'+token),sig))return null;
    const entries=JSON.parse(Buffer.from(token,'base64url').toString('utf8'));
    return assertEntries(entries,now);
  }catch{return null;}
}
function entryUrls([expires,id],base,secret){
  const prefix='results/'+expires+'/'+id+'/';
  return {original:signedUrl(base,prefix+'original.jpg',expires,secret),preview:signedUrl(base,prefix+'preview.jpg',expires,secret)};
}
function flexGallery(messages,{base,secret,label='',now=Date.now()}){
  if(!/^[A-Z0-9_-]{0,30}$/.test(label))label='';
  const entries=assertEntries(messages.map(m=>entryFromMessage(m,{base,secret,now})),now);
  const urls=entries.map(e=>entryUrls(e,base,secret));
  // Compact mosaic: show every photo but avoid five tall rows of thumbnails.
  const plans={2:[2],3:[3],4:[2,2],5:[2,3],6:[3,3],7:[3,4],8:[4,4],9:[3,3,3],10:[3,3,4]};
  const rows=[];let offset=0;
  for(const count of plans[urls.length]){
    rows.push({type:'box',layout:'horizontal',spacing:'xs',contents:urls.slice(offset,offset+count).map(u=>({
      type:'image',url:u.preview,flex:1,size:'full',aspectRatio:'1:1',aspectMode:'cover',
      backgroundColor:'#F0F4F8',action:{type:'uri',uri:u.original}
    }))});
    offset+=count;
  }
  const title='Watermark Bot'+(label?' · '+label:'');
  return {type:'flex',altText:title+' | สำเร็จ '+entries.length+' ภาพ',contents:{
    type:'bubble',size:'kilo',
    body:{type:'box',layout:'vertical',spacing:'xs',paddingAll:'8px',contents:[
      {type:'text',text:(label||'Watermark Bot')+' · '+entries.length+' ภาพ',color:'#002D74',weight:'bold',size:'sm',wrap:true},
      {type:'box',layout:'vertical',spacing:'xs',contents:rows},
      {type:'text',text:'แตะภาพเพื่อดูขนาดจริง',size:'xs',color:'#52647A',align:'center',wrap:true},
      {type:'button',style:'primary',color:'#002D74',height:'sm',action:{type:'uri',label:'ดาวน์โหลด ZIP',uri:directZipUrl(entries,base,secret,now)}}
    ]}
  }};
}
// Only the Netlify Gallery adapter opts into a larger logical reply.
function planGalleryDelivery(images){
  if(!images.length)return {status:'empty',requests:[]};
  if(images.length>MAX_GALLERY_IMAGES)return {status:'too-many',count:images.length,requests:[]};
  return {status:'ready',count:images.length,requests:[{type:'reply',images}]};
}
function withGalleryReplies(line,options){
  return {...line,reply:(token,messages)=>{
    // Preserve native single images, text/error replies and original delivery contract.
    const grouped=messages.length>1&&messages.every(m=>m.type==='image')?[flexGallery(messages,options)]:messages;
    return line.reply(token,grouped);
  }};
}
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function downloadScript(){return clientScript;}
function galleryHtml(entries,base,secret,nonce,large=false){
  const images=entries.map(e=>entryUrls(e,base,secret));
  const cards=images.map((u,i)=>`<article><a href="${esc(u.original)}" target="_blank" rel="noopener noreferrer"><img src="${esc(u.preview)}" alt="ภาพที่ ${i+1}"></a><a class="individual" data-original href="${esc(u.original)}" download="watermark-${String(i+1).padStart(2,'0')}.jpg">ดาวน์โหลดภาพ ${i+1}</a></article>`).join('');
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Watermark Bot</title><style nonce="${nonce}">*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;font-family:system-ui,sans-serif;background:#eef3f8;color:#163149}main{max-width:680px;margin:auto;padding:20px}header{margin-bottom:18px}h1{color:#002D74;margin:0 0 6px;font-size:24px}p{line-height:1.5}section{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}article{background:#fff;border-radius:12px;overflow:hidden;border:1px solid #dce5ef}img{display:block;width:100%;aspect-ratio:4/3;object-fit:contain;background:#e1eaf3}.individual{display:block;text-align:center;padding:12px 4px;color:#002D74;font-size:14px;text-decoration:none}button,#ready{display:block;width:100%;border:0;border-radius:10px;padding:14px;background:#002D74;color:white;text-align:center;font-weight:700;font-size:16px;text-decoration:none;cursor:pointer;margin-top:16px}button:disabled{opacity:.55}#status{min-height:42px;font-size:14px;color:#52647A}small{display:block;color:#52647A;line-height:1.5}a:focus-visible,button:focus-visible{outline:3px solid #6ab8de;outline-offset:3px}</style></head><body><main><header><h1>Watermark Bot</h1><p>ภาพพร้อมดาวน์โหลด ${entries.length} ภาพ</p>${large?'<p>ไฟล์ชุดนี้มีขนาดเกินขีดจำกัดการดาวน์โหลดตรง กรุณากดดาวน์โหลด ZIP ด้านล่างเพื่อรับภาพคุณภาพเดิมทั้งหมด</p>':''}</header><section>${cards}</section><button id="zip" type="button">ดาวน์โหลดทั้งหมด (ZIP)</button><p id="status" role="status" aria-live="polite"></p><a id="ready" hidden>แตะเพื่อดาวน์โหลด ZIP</a><small>หาก LINE เปิดไฟล์ ZIP ไม่ได้ ให้เปิดหน้านี้ในเบราว์เซอร์ภายนอก ลิงก์มีอายุไม่เกิน 6 ชั่วโมง</small></main><script nonce="${nonce}">${downloadScript()}</script></body></html>`;
}
function galleryResponse(req,{base,secret,now=Date.now()}){
  const common={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
  if(req.method!=='GET'&&req.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:common});
  const entries=verifyGallery(req.url,secret,now);
  if(!entries)return new Response('Not found or expired',{status:404,headers:common});
  const nonce=randomBytes(18).toString('base64');
  const headers={...common,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; img-src 'self'; connect-src 'self'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
  return new Response(req.method==='HEAD'?null:galleryHtml(entries,base,secret,nonce,new URL(req.url).searchParams.get('large')==='1'),{headers});
}
module.exports={MAX_GALLERY_IMAGES,planGalleryDelivery,flexGallery,withGalleryReplies,galleryUrl,directZipUrl,verifyGallery,entryUrls,galleryResponse,downloadScript};
