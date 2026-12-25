'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{Script}=require('node:vm');
const {randomUUID}=require('node:crypto');
const {signedUrl,TTL}=require('../netlify/lib/blob-adapter.cjs');
const {mac}=require('../netlify/lib/config.cjs');
const {flexGallery,withGalleryReplies,galleryUrl,verifyGallery,galleryResponse,downloadScript}=require('../netlify/lib/gallery.cjs');
const {buildZip,crc32}=require('../netlify/lib/gallery-zip.cjs');
const {runJob}=require('../functions/src/job-runner.cjs');
const now=1800000000000,base='https://watermark-bot.netlify.app',secret='test-gallery-signing-secret-only-not-real';
const entry=(t=now+TTL)=>[t,randomUUID()];
const image=([t,id])=>{
  const prefix='results/'+t+'/'+id+'/';
  return {type:'image',originalContentUrl:signedUrl(base,prefix+'original.jpg',t,secret),previewImageUrl:signedUrl(base,prefix+'preview.jpg',t,secret)};
};
const opts={base,secret,now,label:'DBK'};
test('2–5 results are rendered as a single ordered Flex gallery with correctly signed original and ZIP links',()=>{
  for(let n=2;n<=5;n++){
    const entries=Array.from({length:n},()=>entry()),messages=entries.map(image),flex=flexGallery(messages,opts);
    assert.equal(flex.type,'flex');
    const body=flex.contents.body.contents;
    const thumbnails=body[1].contents.flatMap(row=>row.contents);
    assert.equal(thumbnails.length,n);
    assert.deepEqual(thumbnails.map(x=>x.url),messages.map(x=>x.previewImageUrl));
    assert.deepEqual(thumbnails.map(x=>x.action.uri),messages.map(x=>x.originalContentUrl));
    assert.ok(thumbnails.every(x=>x.aspectMode==='cover'&&x.aspectRatio==='1:1'));
    const zip=body.at(-1).action.uri;
    assert.ok(zip.length<1000);
    assert.deepEqual(verifyGallery(zip,secret,now),entries);
    assert.ok(Buffer.byteLength(JSON.stringify(flex.contents))<30000);
  }
});
test('Gallery denies tampering, duplicate IDs, invalid signature, wrong secret, wrong pair and expiration',()=>{
  const entries=[entry(now+10000),entry(now+20000)],link=galleryUrl(entries,base,secret,now);
  assert.equal(verifyGallery(link,'different-secret',now),null);
  const tamper=new URL(link);tamper.searchParams.set('g',tamper.searchParams.get('g')+'x');
  assert.equal(verifyGallery(tamper,secret,now),null);
  const duplicate=new URL(link);duplicate.searchParams.append('s',duplicate.searchParams.get('s'));
  assert.equal(verifyGallery(duplicate,secret,now),null);
  assert.equal(verifyGallery(link,secret,now+10000),null);
  assert.throws(()=>galleryUrl([entries[0],entries[0]],base,secret,now));
  assert.throws(()=>galleryUrl([entries[0],entry(now+TTL+120000)],base,secret,now));
  const forged=new URL(link),payload=Buffer.from(JSON.stringify([entries[0],entries[0]])).toString('base64url');
  forged.searchParams.set('g',payload);forged.searchParams.set('s',mac(secret,'gallery:v1:'+payload));
  assert.equal(verifyGallery(forged,secret,now),null);
  const a=image(entries[0]),b=image(entries[1]);
  assert.throws(()=>flexGallery([{...a,previewImageUrl:b.previewImageUrl},b],opts));
  assert.throws(()=>flexGallery([{...a,originalContentUrl:a.originalContentUrl.replace(base,'https://elsewhere.example')},b],opts));
});
test('reply adapter preserves single native image and text; groups multiple images into one reply',async()=>{
  const calls=[],line={reply:async(t,m)=>calls.push({t,m})},adapter=withGalleryReplies(line,opts);
  const a=image(entry()),b=image(entry()),text={type:'text',text:'test'};
  await adapter.reply('t',[a]);await adapter.reply('t',[text]);await adapter.reply('t',[a,b]);
  assert.deepEqual(calls[0].m,[a]);assert.deepEqual(calls[1].m,[text]);
  assert.equal(calls[2].m.length,1);assert.equal(calls[2].m[0].type,'flex');
});
test('gallery page serves only valid unexpired signed links, no secret, no public cache or external dependencies',async()=>{
  const entries=[entry(),entry()],link=galleryUrl(entries,base,secret,now);
  const response=galleryResponse(new Request(link),opts);
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
  assert.match(response.headers.get('content-security-policy'),/default-src 'none'/);
  const html=await response.text();
  assert.ok(!html.includes(secret));assert.equal((html.match(/data-original href=/g)||[]).length,2);
  assert.ok(html.includes('ดาวน์โหลดทั้งหมด (ZIP)'));assert.ok(html.includes('application/zip'));
  new Script(downloadScript());
  const code=html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];new Script(code);
  assert.equal((await galleryResponse(new Request(link,{method:'HEAD'}),opts).text()),'');
  assert.equal(galleryResponse(new Request(base+'/.netlify/functions/watermark-gallery'),opts).status,404);
  assert.equal(galleryResponse(new Request(link,{method:'POST'}),opts).status,405);
  assert.equal(galleryResponse(new Request(link),{...opts,now:now+TTL}).status,404);
});
test('ZIP contains original, unmodified bytes with valid CRC, central directory and file names',async()=>{
  const contents=[Uint8Array.from([255,216,1,2,255,217]),Uint8Array.from([255,216,3,4,5,255,217])];
  assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
  const blob=buildZip(contents.map((data,i)=>({name:'watermark-0'+(i+1)+'.jpg',data})));
  assert.equal(blob.type,'application/zip');
  const bytes=Buffer.from(await blob.arrayBuffer()),end=bytes.length-22;
  assert.equal(bytes.readUInt32LE(end),0x06054b50);
  assert.equal(bytes.readUInt16LE(end+10),2);
  let offset=0;
  for(let i=0;i<contents.length;i++){
    assert.equal(bytes.readUInt32LE(offset),0x04034b50);
    assert.equal(bytes.readUInt32LE(offset+14),crc32(contents[i]));
    const len=bytes.readUInt32LE(offset+18),nl=bytes.readUInt16LE(offset+26);
    assert.equal(bytes.subarray(offset+30,offset+30+nl).toString(),'watermark-0'+(i+1)+'.jpg');
    assert.deepEqual(bytes.subarray(offset+30+nl,offset+30+nl+len),Buffer.from(contents[i]));
    offset+=30+nl+len;
  }
  assert.equal(bytes.readUInt32LE(end+16),offset);assert.equal(bytes.readUInt32LE(offset),0x02014b50);
  assert.throws(()=>buildZip([{name:'../file.jpg',data:contents[0]}]));
});
test('actual job runner acknowledges all 5 IDs in one Flex reply and does not enable push or drop queue entries',async()=>{
  const sent=[],attempts=[],delivered=[],pending=Array.from({length:5},(_,i)=>({id:'m'+i,scope:'scope',timestamp:now,index:i+1,total:5,setId:'set'}));
  const line=withGalleryReplies({reply:async(t,m)=>sent.push(m),push:async()=>{throw Error('unexpected push');}},opts);
  const store={begin:async()=>true,pending:async()=>pending,markSending:async(id,a)=>attempts.push(a),markDelivered:async(id,ids)=>delivered.push(...ids),clearSending:async()=>{},finish:async()=>{}};
  const job={id:'job',scope:'scope',groupId:'group',command:'/dbk',cutoff:now,receivedAt:now,replyToken:'reply'};
  const result=await runJob(job,{store,line,loadPreset:async()=>({id:'dbk'}),processImage:async()=>image(entry()),allowPush:false,clock:()=>now,wait:async()=>{},settleMs:0,maxSettleMs:0});
  assert.equal(result.status,'done');assert.equal(delivered.length,5);assert.equal(attempts.length,1);
  assert.equal(sent.length,1);assert.equal(sent[0].length,1);assert.equal(sent[0][0].type,'flex');
  assert.deepEqual(delivered,pending.map(x=>x.id));
});
test('browser download button creates ZIP from original URLs and preserves all bytes',async()=>{
  const actual=[new Uint8Array([255,216,11,255,217]),new Uint8Array([255,216,22,255,217])];
  const urls=['https://example.com/one','https://example.com/two'];
  let click,created,readyClicked=false;
  const button={disabled:false,addEventListener:(name,fn)=>{assert.equal(name,'click');click=fn;}};
  const status={textContent:''},ready={hidden:true,click:()=>{readyClicked=true}};
  const document={querySelectorAll:()=>urls.map(href=>({href})),getElementById:id=>({zip:button,status,ready}[id])};
  const fetch=async url=>new Response(actual[urls.indexOf(url)],{headers:{'content-type':'image/jpeg'}});
  new Script(downloadScript()).runInNewContext({document,fetch,Uint8Array,Uint32Array,DataView,TextEncoder,Blob,URL:{createObjectURL:blob=>{created=blob;return 'blob:test';},revokeObjectURL:()=>{}},Error,Array,Number,String});
  await click();
  assert.equal(ready.hidden,false);assert.equal(ready.download,'watermark-images.zip');assert.equal(readyClicked,true);
  assert.equal(button.disabled,false);assert.equal(created.type,'application/zip');
  const expected=buildZip(actual.map((data,i)=>({name:'watermark-0'+(i+1)+'.jpg',data})));
  assert.deepEqual(Buffer.from(await created.arrayBuffer()),Buffer.from(await expected.arrayBuffer()));
});
