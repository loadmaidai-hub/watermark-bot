'use strict';
const crypto=require('node:crypto');
function verifySignature(raw,signature,secret){
  if(!Buffer.isBuffer(raw)||typeof signature!=='string'||!signature||typeof secret!=='string'||!secret)return false;
  const expected=crypto.createHmac('sha256',secret).update(raw).digest();
  let supplied;try{supplied=Buffer.from(signature,'base64');}catch{return false;}
  return supplied.length===expected.length&&crypto.timingSafeEqual(expected,supplied);
}
const hash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
module.exports={verifySignature,hash};
