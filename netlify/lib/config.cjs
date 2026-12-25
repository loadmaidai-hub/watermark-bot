'use strict';
const { createHmac, timingSafeEqual } = require('node:crypto');

function secret(env, name, min=1) {
  const value = env[name];
  if (typeof value !== 'string' || value.length < min) throw Error('Missing or invalid configuration: '+name);
  return value;
}
function origin(env) {
  const u = new URL(secret(env,'WM_PUBLIC_BASE_URL'));
  if(u.protocol!=='https:' || u.username || u.password || u.pathname!=='/' || u.search || u.hash) throw Error('Invalid WM_PUBLIC_BASE_URL');
  return u.origin;
}
function mac(key, text) {
  return createHmac('sha256', key).update(text).digest('hex');
}
function equalMac(expected, provided) {
  if(typeof provided!=='string'||!/^[a-f0-9]{64}$/.test(provided)) return false;
  return timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(provided,'hex'));
}
function dispatchBody(jobId, key, now=Date.now()) {
  if(!/^[a-f0-9]{64}$/.test(jobId)) throw Error('Invalid job ID');
  const body=JSON.stringify({jobId,issuedAt:now});
  return {body,signature:mac(key,'dispatch:'+body)};
}
function verifyDispatch(raw, signature, key, now=Date.now()) {
  if(typeof raw!=='string'||raw.length>512||!equalMac(mac(key,'dispatch:'+raw),signature)) return null;
  try {
    const data=JSON.parse(raw);
    if(!/^[a-f0-9]{64}$/.test(data.jobId)||!Number.isSafeInteger(data.issuedAt)||Math.abs(now-data.issuedAt)>5*60*1000) return null;
    return data.jobId;
  }catch{return null;}
}
module.exports={secret,origin,mac,equalMac,dispatchBody,verifyDispatch};
