'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
let sharp;try{sharp=require('../functions/node_modules/sharp');}catch{}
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
