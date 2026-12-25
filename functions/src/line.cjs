'use strict';
class LineError extends Error{
  constructor(message,{status=0,uncertain=false,invalidReply=false}={}){super(message);this.name='LineError';this.status=status;this.uncertain=uncertain;this.invalidReply=invalidReply;}
}
function lineClient(token,{fetchImpl=fetch,timeoutMs=12000,maxBytes=25*1024*1024}={}){
  async function api(path,body,retryKey){
    const headers={'Authorization':'Bearer '+token,'Content-Type':'application/json'};
    if(retryKey)headers['X-Line-Retry-Key']=retryKey;
    let res;try{res=await fetchImpl('https://api.line.me/v2/bot/message/'+path,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs)});}
    catch{throw new LineError('LINE request ended without an acknowledged response',{uncertain:true});}
    if(res.ok||(retryKey&&res.status===409&&res.headers.get('x-line-accepted-request-id')))return true;
    const message=await res.text().catch(()=>'');
    throw new LineError('LINE returned '+res.status,{status:res.status,uncertain:res.status>=500,invalidReply:path==='reply'&&res.status===400&&/invalid reply token/i.test(message)});
  }
  return{
    reply:(replyToken,messages)=>api('reply',{replyToken,messages}),
    push:(groupId,messages,retryKey)=>api('push',{to:groupId,messages},retryKey),
    async getImage(messageId){
      const res=await fetchImpl('https://api-data.line.me/v2/bot/message/'+encodeURIComponent(messageId)+'/content',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(timeoutMs)});
      if(!res.ok)throw new Error('LINE image unavailable ('+res.status+')');
      const len=Number(res.headers.get('content-length')||0);if(len>maxBytes)throw Error('Image exceeds download limit');
      const ct=res.headers.get('content-type')||'';if(ct&&!/^image\//i.test(ct)&&!/^application\/octet-stream/i.test(ct))throw Error('Not an image');
      const rdr=res.body?.getReader();if(!rdr)throw Error('LINE returned no image content');
      let size=0;const chunks=[];try{for(;;){const {done,value}=await rdr.read();if(done)break;size+=value.length;if(size>maxBytes)throw Error('Image exceeds download limit');chunks.push(Buffer.from(value));}}finally{await rdr.cancel().catch(()=>{});}
      return Buffer.concat(chunks);
    }
  };
}
module.exports={lineClient,LineError};
