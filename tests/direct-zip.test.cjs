'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {TTL,signedUrl}=require('../netlify/lib/blob-adapter.cjs');
const {galleryUrl,directZipUrl,verifyGallery,flexGallery,galleryResponse}=require('../netlify/lib/gallery.cjs');
const {buildZip}=require('../netlify/lib/gallery-zip.cjs');
const {DIRECT_ZIP_MAX_BYTES,directZipResponse}=require('../netlify/lib/direct-zip.cjs');
const now=1800000000000,base='https://watermark-bot.netlify.app',secret='test-signing-secret-never-used-in-production';
const opts={base,secret,now};
function setup(n=10){
  const entries=Array.from({length:n},(_,i)=>[now+TTL+i,randomUUID()]);
  const key=([e,id])=>'results/'+e+'/'+id+'/original.jpg';
  const photos=entries.map((_,i)=>Uint8Array.from([255,216,i,255,217]));
  const blobs=new Map(entries.map((e,i)=>[key(e),{metadata:{expires:e[0],size:photos[i].length},bytes:photos[i]}]));
  const calls=[],canceled=[];
  const results={getWithMetadata:async(k,o)=>{
    calls.push(k);assert.equal(o.type,'stream');assert.equal(o.consistency,'strong');
    const b=blobs.get(k);if(!b)return null;
    return {metadata:b.metadata,data:new ReadableStream({
      start(c){if(!b.lazy){c.enqueue(b.bytes);c.close();}},
      cancel(){canceled.push(k);}
    })};
  }};
  const messages=entries.map(([e,id])=>({type:'image',
    originalContentUrl:signedUrl(base,'results/'+e+'/'+id+'/original.jpg',e,secret),
    previewImageUrl:signedUrl(base,'results/'+e+'/'+id+'/preview.jpg',e,secret)}));
  const url=directZipUrl(entries,base,secret,now);
  return {entries,key,photos,blobs,calls,canceled,results,messages,url};
}
test('LINE button links directly to ZIP function, opens device browser and keeps full signed 10-photo set',()=>{
  const s=setup(),m=flexGallery(s.messages,opts),url=m.contents.body.contents.at(-1).action.uri;
  assert.equal(url,s.url);assert.ok(url.length<=1000);
  const u=new URL(url);assert.equal(u.pathname,'/.netlify/functions/watermark-zip');
  assert.equal(u.searchParams.get('openExternalBrowser'),'1');
  assert.deepEqual(verifyGallery(url,secret,now),s.entries);
});
test('one GET returns a real streamed ZIP attachment with all ten full-size image bytes and no HTML',async()=>{
  const s=setup(),res=await directZipResponse(new Request(s.url),s.results,opts);
  assert.equal(res.status,200);assert.equal(res.headers.get('content-type'),'application/zip');
  assert.match(res.headers.get('content-disposition'),/^attachment; filename="watermark-images.zip"$/);
  assert.match(res.headers.get('cache-control'),/no-store/);
  const bytes=Buffer.from(await res.arrayBuffer());
  const expected=Buffer.from(await buildZip(s.photos.map((data,i)=>({name:'watermark-'+String(i+1).padStart(2,'0')+'.jpg',data}))).arrayBuffer());
  assert.deepEqual(bytes,expected);
  assert.equal(Number(res.headers.get('content-length')),bytes.length);
  assert.deepEqual(s.calls,s.entries.map(s.key));
});
test('HEAD provides same ZIP headers without reading large lazy image streams',async()=>{
  const s=setup(2);
  for(const b of s.blobs.values())b.lazy=true;
  const res=await directZipResponse(new Request(s.url,{method:'HEAD'}),s.results,opts);
  assert.equal(res.status,200);assert.equal(await res.text(),'');assert.equal(s.canceled.length,2);
  assert.equal(res.headers.get('content-type'),'application/zip');
});
test('signed oversized ZIP redirects to old full-quality download page without constructing a partial ZIP',async()=>{
  const s=setup();
  for(const b of s.blobs.values()){b.metadata.size=2_000_000;b.lazy=true;}
  const res=await directZipResponse(new Request(s.url),s.results,opts);
  assert.equal(DIRECT_ZIP_MAX_BYTES,19_000_000);
  assert.equal(res.status,303);assert.equal(await res.text(),'');assert.equal(s.canceled.length,10);
  const u=new URL(res.headers.get('location'));
  assert.equal(u.pathname,'/.netlify/functions/watermark-gallery');assert.equal(u.searchParams.get('large'),'1');
  assert.deepEqual(verifyGallery(u,secret,now),s.entries);
  const page=await galleryResponse(new Request(u),opts).text();
  assert.match(page,/เกินขีดจำกัดการดาวน์โหลดตรง/);
  assert.equal((page.match(/data-original href=/g)||[]).length,10);
});
test('tampered, expired and non-GET URLs never open the blob store',async()=>{
  const s=setup(),u=new URL(s.url);u.searchParams.set('g',u.searchParams.get('g')+'x');
  assert.equal((await directZipResponse(new Request(u),s.results,opts)).status,404);
  assert.equal((await directZipResponse(new Request(s.url),s.results,{...opts,now:now+TTL})).status,404);
  assert.equal((await directZipResponse(new Request(s.url,{method:'POST'}),s.results,opts)).status,405);
  assert.equal(s.calls.length,0);
});
test('missing or corrupt image never produces a partial ZIP or successful attachment',async()=>{
  const missing=setup(2);missing.blobs.delete(missing.key(missing.entries[1]));
  assert.equal((await directZipResponse(new Request(missing.url),missing.results,opts)).status,404);
  const corrupt=setup(2);corrupt.blobs.get(corrupt.key(corrupt.entries[0])).metadata.size++;
  const res=await directZipResponse(new Request(corrupt.url),corrupt.results,opts);
  assert.equal(res.status,503);assert.equal(res.headers.get('content-disposition'),null);
});
test('legacy Gallery links still open the existing HTML page',async()=>{
  const s=setup(2),url=galleryUrl(s.entries,base,secret,now);
  const res=galleryResponse(new Request(url),opts);
  assert.equal(res.status,200);assert.match(res.headers.get('content-type'),/^text\/html/);
  assert.equal((await res.text()).includes('ดาวน์โหลดทั้งหมด (ZIP)'),true);
});
test('ten 1-MB images produce a complete streamed ZIP above the buffered response ceiling',async()=>{
  const s=setup();
  for(const [i,e] of s.entries.entries()){
    const b=s.blobs.get(s.key(e));
    b.bytes=new Uint8Array(1_000_000).fill(i);b.metadata.size=b.bytes.length;
  }
  const res=await directZipResponse(new Request(s.url),s.results,opts);
  assert.equal(res.status,200);assert.ok(res.body instanceof ReadableStream);
  const bytes=Buffer.from(await res.arrayBuffer());
  assert.ok(bytes.length>10_000_000&&bytes.length<DIRECT_ZIP_MAX_BYTES);
  assert.equal(bytes.length,Number(res.headers.get('content-length')));
  assert.equal(bytes.readUInt16LE(bytes.length-22+10),10);
  let at=0;
  for(const [i,e] of s.entries.entries()){
    assert.equal(bytes.readUInt32LE(at),0x04034b50);
    const length=bytes.readUInt32LE(at+18),nameLength=bytes.readUInt16LE(at+26);
    assert.equal(length,1_000_000);
    assert.deepEqual(bytes.subarray(at+30+nameLength,at+30+nameLength+length),Buffer.from(s.blobs.get(s.key(e)).bytes));
    at+=30+nameLength+length;
  }
  assert.equal(bytes.readUInt32LE(at),0x02014b50);
});
