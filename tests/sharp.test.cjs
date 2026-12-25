'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
let sharp;try{sharp=require('../functions/node_modules/sharp');}catch{try{sharp=require('sharp');}catch{}}
test('server Sharp adapter preserves dimensions and applies transparent logo', {skip:!sharp},async()=>{
  const {markImage}=require('../functions/src/watermark.cjs'),{resolvePreset}=require('../functions/src/presets.cjs');
  const photo=await sharp({create:{width:800,height:600,channels:3,background:'#164678'}}).png().toBuffer();
  const pixel=Buffer.alloc(100*50*4);
  for(let y=39;y<49;y++)for(let x=65;x<97;x++){let i=(y*100+x)*4;pixel.fill(255,i,i+4);}
  const logo=await sharp(pixel,{raw:{width:100,height:50,channels:4}}).png().toBuffer();
  const result=await markImage(photo,logo,resolvePreset('bpk'));
  const meta=await sharp(result.original).metadata();assert.equal(meta.width,800);assert.equal(meta.height,600);
  assert.ok(result.original.length<=10000000&&result.preview.length<=1000000);
  const raw=await sharp(result.original).raw().toBuffer();const white=raw.filter(v=>v>240).length;assert.ok(white>100,'white mark is visible');
});
test('server Sharp adapter accepts portrait and center network mark', {skip:!sharp},async()=>{
  const {markImage}=require('../functions/src/watermark.cjs'),{resolvePreset}=require('../functions/src/presets.cjs');
  const image=await sharp({create:{width:400,height:800,channels:3,background:'#153758'}}).jpeg({quality:95}).toBuffer();
  const logo=await sharp({create:{width:500,height:100,channels:4,background:{r:255,g:255,b:255,alpha:.65}}}).png().toBuffer();
  const result=await markImage(image,logo,resolvePreset('bdms3h'));
  const meta=await sharp(result.original).metadata();assert.equal(meta.width,400);assert.equal(meta.height,800);
});

test('fast JPEG retains quality 95 and original dimensions when within limit', {skip:!sharp},async()=>{
  const {encodeWithinLimit}=require('../functions/src/watermark.cjs');
  const w=512,h=384,raw=Buffer.alloc(w*h*3);let seed=912;
  for(let i=0;i<raw.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;raw[i]=seed>>>24;}
  const pipe=sharp(raw,{raw:{width:w,height:h,channels:3}});
  const expected=await pipe.clone().jpeg({quality:95,mozjpeg:false,optimiseCoding:true,quantisationTable:3}).toBuffer();
  const actual=await encodeWithinLimit(pipe,w,h);
  assert.deepEqual(actual,expected);
  const meta=await sharp(actual).metadata();assert.equal(meta.width,w);assert.equal(meta.height,h);
});
test('size fallback encodes from original source rather than recompressing the 95 JPEG', {skip:!sharp},async()=>{
  const {encodeWithinLimit}=require('../functions/src/watermark.cjs');
  const w=512,h=384,raw=Buffer.alloc(w*h*3);let seed=314;
  for(let i=0;i<raw.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;raw[i]=seed>>>24;}
  const pipe=sharp(raw,{raw:{width:w,height:h,channels:3}});
  const q95=await pipe.clone().jpeg({quality:95,mozjpeg:false,optimiseCoding:true,quantisationTable:3}).toBuffer();
  const q90=await pipe.clone().jpeg({quality:90,mozjpeg:false,optimiseCoding:true,quantisationTable:3}).toBuffer();
  assert.ok(q95.length>q90.length);
  const actual=await encodeWithinLimit(pipe,w,h,q90.length);
  assert.deepEqual(actual,q90);
  const meta=await sharp(actual).metadata();assert.equal(meta.width,w);assert.equal(meta.height,h);
  await assert.rejects(()=>encodeWithinLimit(pipe,w,h,1),/Output exceeds LINE image limit/);
});
test('fast watermark preserves EXIF rotation and preview dimensions', {skip:!sharp},async()=>{
  const {markImage}=require('../functions/src/watermark.cjs'),{resolvePreset}=require('../functions/src/presets.cjs');
  const photo=await sharp({create:{width:1200,height:800,channels:3,background:'#3b516a'}}).jpeg({quality:95}).withMetadata({orientation:6}).toBuffer();
  const logo=await sharp({create:{width:480,height:100,channels:4,background:{r:255,g:255,b:255,alpha:.8}}}).png().toBuffer();
  const result=await markImage(photo,logo,{...resolvePreset('dbk'),opacity:70});
  const meta=await sharp(result.original).metadata(),preview=await sharp(result.preview).metadata();
  assert.equal(meta.width,800);assert.equal(meta.height,1200);
  assert.equal(Math.max(preview.width,preview.height),640);
  assert.ok(result.original.length<=10000000&&result.preview.length<=1000000);
});
