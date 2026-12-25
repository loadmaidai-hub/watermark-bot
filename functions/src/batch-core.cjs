'use strict';
/**
 * Pure LINE batch workflow: no credentials, network, Firebase or filesystem.
 * A Firebase adapter must atomically claim pending image IDs by group + sender.
 */
const DEFAULT_TTL_MS=10*60*1000, LINE_MAX_MESSAGES=5;
const COMMANDS=['/bpk','/bsi','/dbk','/bdms3h','/bdms4h','/cancer'];
function parseCommand(text,commands=COMMANDS){
  const command=String(text||'').trim().toLowerCase();
  if(command==='/cancel'||command==='/help')return command;
  return commands.includes(command)?command:null;
}
function queueScope(event,allowedGroup){
  const source=event?.source;
  if(source?.type!=='group'||source.groupId!==allowedGroup||!source.userId)return null;
  return source.groupId+':'+source.userId;
}
function normalizeImage(event,allowedGroup){
  const scope=queueScope(event,allowedGroup);
  if(!scope||event?.type!=='message'||event.message?.type!=='image'||!event.message.id||event.message.contentProvider?.type==='external')return null;
  const s=event.message.imageSet;
  return {scope,id:String(event.message.id),timestamp:Number(event.timestamp),setId:s?.id?String(s.id):null,index:Number(s?.index)||null,total:Number(s?.total)||null};
}
function selectBatch(entries,{scope,now,ttlMs=DEFAULT_TTL_MS,before=now,maxImages=50}){
  const seen=new Set();
  const pending=entries.filter(e=>e.scope===scope&&Number.isFinite(e.timestamp)&&e.timestamp<=before&&e.timestamp>=now-ttlMs&&!e.processed)
    .filter(e=>{if(seen.has(e.id))return false;seen.add(e.id);return true;});
  // A multi-image LINE send is not guaranteed to arrive in imageSet.index order.
  const groups=new Map();
  for(const e of pending){const key=e.setId?'set:'+e.setId:'single:'+e.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);}
  const incomplete=[];
  for(const [key,g] of groups){const expected=Math.max(...g.map(x=>x.total||0));if(expected&&g.length<expected)incomplete.push({key,received:g.length,expected});g.sort((a,b)=>(a.index??0)-(b.index??0)||a.timestamp-b.timestamp||a.id.localeCompare(b.id));}
  const ordered=[...groups.values()].sort((a,b)=>Math.min(...a.map(e=>e.timestamp))-Math.min(...b.map(e=>e.timestamp))||a[0].id.localeCompare(b[0].id)).flat();
  return {entries:ordered,incomplete,tooMany:ordered.length>maxImages};
}
function planDelivery(images,{allowPush=false}={}){
  if(!images.length)return {status:'empty',requests:[]};
  if(images.length>LINE_MAX_MESSAGES&&!allowPush)return {status:'push-authorization-required',count:images.length,requests:[]};
  const requests=[];
  for(let i=0;i<images.length;i+=LINE_MAX_MESSAGES)requests.push({type:i===0?'reply':'push',images:images.slice(i,i+LINE_MAX_MESSAGES)});
  return {status:'ready',count:images.length,requests};
}
module.exports={COMMANDS,DEFAULT_TTL_MS,LINE_MAX_MESSAGES,parseCommand,queueScope,normalizeImage,selectBatch,planDelivery};
