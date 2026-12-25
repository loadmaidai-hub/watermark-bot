'use strict';
const {selectBatch}=require('../../functions/src/batch-core.cjs');
const batchKey=e=>e.setId?'set:'+e.setId:'single:'+e.id;
function ensureComplete(result){
  if(result.incomplete.length||!result.entries.length)return result;
  // If LINE identifies an image set, do not silently process an unknown or partial set.
  const group=result.entries;
  if(group[0].setId){
    const totals=new Set(group.map(e=>e.total).filter(n=>Number.isInteger(n)&&n>0));
    const total=totals.size===1?[...totals][0]:null;
    const indexes=new Set(group.map(e=>e.index));
    if(!total||group.length!==total||indexes.size!==total||group.some(e=>!Number.isInteger(e.index)||e.index<1||e.index>total)){
      return {...result,incomplete:[{key:batchKey(group[0]),received:group.length,expected:total}]};
    }
  }
  return result;
}
function selectSmartBatch(entries,options,job){
  // Only a verified archived explicit quote bypasses the recent-queue TTL.
  if(job?.photoArchiveId&&job?.photoTarget)options={...options,ttlMs:Infinity};
  const all=selectBatch(entries,options);
  const target=job?.photoTarget;
  if(target){
    // Never fall back to the latest picture, another set or another sender.
    const anchor=all.entries.find(e=>e.id===target.messageId);
    if(!anchor||batchKey(anchor)!==target.key)return {entries:[],incomplete:[],tooMany:false,targetMissing:true};
    return ensureComplete(selectBatch(entries.filter(e=>batchKey(e)===target.key),options));
  }
  // An unquoted command is safe only when exactly one logical LINE image set is pending.
  if(new Set(all.entries.map(batchKey)).size>1)return {entries:[],incomplete:[],tooMany:false,ambiguous:true};
  return ensureComplete(all);
}
module.exports={batchKey,selectSmartBatch};
