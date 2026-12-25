'use strict';
const Engine=require('./watermark-engine.cjs');
const defaults=Object.fromEntries(Engine.defaults().map(p=>[p.id,{...p,assetPath:'logos/'+p.id+(['bdms3h','bdms4h','cancer'].includes(p.id)?'.webp':'.png')}]));
function resolvePreset(id,custom){
  if(!/^[a-z0-9_-]{1,30}$/.test(id))return null;
  const base=defaults[id];if(!base&&!custom)return null;
  const p={...(base||{id,name:id,command:'/'+id,referenceSize:91,size:91,opacity:100,anchor:'bottom-right',horizontal:0,vertical:1,referenceWidth:107,enabled:true,lockedAnchor:false}),...(custom||{}),id,command:'/'+id};
  if(!p.enabled)return null;
  if(id==='bdms3h'||id==='bdms4h'){p.anchor='bottom-center';p.horizontal=0;p.lockedAnchor=true;}
  if(!['bottom-right','bottom-center','bottom-left','top-right','top-center','top-left'].includes(p.anchor))throw Error('Invalid anchor');
  const bounds={size:[1,100],referenceSize:[1,100],opacity:[0,100],horizontal:[-20,20],vertical:[0,20],referenceWidth:[10,160]};
  for(const k of Object.keys(bounds)){const n=Number(p[k]),[lo,hi]=bounds[k];if(!Number.isFinite(n)||n<lo||n>hi)throw Error('Invalid preset setting: '+k);p[k]=n;}
  if(typeof p.assetPath!=='string'||!/^logos\/[A-Za-z0-9_.-]+\.(png|webp)$/i.test(p.assetPath)||p.assetPath.includes('..'))throw Error('Invalid logo path');
  return p;
}
module.exports={defaults,resolvePreset};
