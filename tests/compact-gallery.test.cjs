'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {signedUrl,TTL}=require('../netlify/lib/blob-adapter.cjs');
const {flexGallery,withGalleryReplies,verifyGallery}=require('../netlify/lib/gallery.cjs');
const now=1800000000000,base='https://watermark-bot.netlify.app',secret='test-signing-secret-only';
const opts={base,secret,now,label:'BSI'};
function images(n){
  const entries=Array.from({length:n},()=>[now+TTL,randomUUID()]);
  const messages=entries.map(([t,id])=>{
    const key='results/'+t+'/'+id+'/';
    return {type:'image',originalContentUrl:signedUrl(base,key+'original.jpg',t,secret),previewImageUrl:signedUrl(base,key+'preview.jpg',t,secret)};
  });
  return {entries,messages};
}
test('compact kilo bubble shows all 2–10 photos in no more than three mosaic rows',()=>{
  const plans={2:[2],3:[3],4:[2,2],5:[2,3],6:[3,3],7:[3,4],8:[4,4],9:[3,3,3],10:[3,3,4]};
  for(let n=2;n<=10;n++){
    const {messages}=images(n),flex=flexGallery(messages,opts),bubble=flex.contents,body=bubble.body.contents;
    assert.equal(bubble.type,'bubble');assert.equal(bubble.size,'kilo');
    assert.equal(bubble.body.paddingAll,'8px');
    assert.deepEqual(body[1].contents.map(row=>row.contents.length),plans[n]);
    assert.ok(body[1].contents.length<=3);
    assert.equal(body[1].contents.flatMap(row=>row.contents).length,n);
    assert.equal(body[0].text,'BSI · '+n+' ภาพ');
    assert.ok(Buffer.byteLength(JSON.stringify(bubble))<30_000);
  }
});
test('square preview thumbnails link to each full original in source order; ZIP includes all photos',()=>{
  for(let n=2;n<=10;n++){
    const {entries,messages}=images(n),body=flexGallery(messages,opts).contents.body.contents;
    const thumbs=body[1].contents.flatMap(row=>row.contents);
    assert.ok(thumbs.every(x=>x.aspectMode==='cover'&&x.aspectRatio==='1:1'));
    assert.deepEqual(thumbs.map(x=>x.url),messages.map(x=>x.previewImageUrl));
    assert.deepEqual(thumbs.map(x=>x.action.uri),messages.map(x=>x.originalContentUrl));
    assert.equal(body.at(-1).action.label,'ดาวน์โหลด ZIP');
    const url=body.at(-1).action.uri;
    assert.equal(new URL(url).pathname,'/.netlify/functions/watermark-zip');
    assert.deepEqual(verifyGallery(url,secret,now),entries);
  }
});
test('compact gallery is still one LINE Flex message and a single photo stays a native image',async()=>{
  const sent=[],line=withGalleryReplies({reply:async(t,m)=>sent.push(m)},opts);
  const one=images(1).messages,ten=images(10).messages;
  await line.reply('t',one);await line.reply('t',ten);
  assert.deepEqual(sent[0],one);
  assert.equal(sent[1].length,1);assert.equal(sent[1][0].type,'flex');
  assert.equal(sent[1][0].contents.size,'kilo');
});
