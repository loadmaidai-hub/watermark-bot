'use strict';
const {randomUUID}=require('node:crypto');
const MAX_LOGO=15_000_000;
function storageAdapter(bucket,{signedTtlMs=6*60*60*1000}={}){
  async function getLogo(assetPath){const file=bucket.file(assetPath);const [meta]=await file.getMetadata();if(Number(meta.size)>MAX_LOGO)throw Error('Logo file too large');const [buf]=await file.download();if(buf.length>MAX_LOGO)throw Error('Logo file too large');return buf;}
  async function saveResult(jobId,images){
    const prefix='temporary-watermarks/'+jobId+'/'+randomUUID(),orig=bucket.file(prefix+'.jpg'),preview=bucket.file(prefix+'-preview.jpg');
    try{
      await Promise.all([[orig,images.original],[preview,images.preview]].map(([file,buf])=>file.save(buf,{resumable:false,metadata:{contentType:'image/jpeg',cacheControl:'private, no-store'},preconditionOpts:{ifGenerationMatch:0}})));
      const expires=Date.now()+signedTtlMs;
      const [[originalContentUrl],[previewImageUrl]]=await Promise.all([orig,preview].map(file=>file.getSignedUrl({version:'v4',action:'read',expires})));
      if(originalContentUrl.length>2000||previewImageUrl.length>2000)throw Error('Signed URL too long');
      return {type:'image',originalContentUrl,previewImageUrl};
    }catch(e){await Promise.allSettled([orig.delete({ignoreNotFound:true}),preview.delete({ignoreNotFound:true})]);throw e;}
  }
  return{getLogo,saveResult};
}
module.exports={storageAdapter};
