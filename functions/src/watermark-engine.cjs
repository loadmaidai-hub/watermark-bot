/* Deterministic watermark geometry. Canvas + future Sharp adapter can reuse this. */
(function(root){
  const base = [
    {id:'bpk',name:'BPK',command:'/bpk',referenceSize:91,anchor:'bottom-right',aliases:['bpk']},
    {id:'bsi',name:'BSI',command:'/bsi',referenceSize:91,anchor:'bottom-right',aliases:['bsi']},
    {id:'dbk',name:'DBK',command:'/dbk',referenceSize:91,anchor:'bottom-right',aliases:['dbk']},
    {id:'bdms3h',name:'BDMS3H',command:'/bdms3h',referenceSize:42,anchor:'bottom-center',aliases:['bdms3h','logo+3-01','logo301','logo3']},
    {id:'bdms4h',name:'BDMS4H',command:'/bdms4h',referenceSize:42,anchor:'bottom-center',aliases:['bdms4h','logo 4hos(1)','logo4hos1','logo4hos']},
    {id:'cancer',name:'Cancer',command:'/cancer',referenceSize:91,anchor:'bottom-right',aliases:['cancer']}
  ];
  const defaults=()=>base.map(p=>({...p,size:p.referenceSize,opacity:100,horizontal:0,vertical:1,referenceWidth:107,enabled:true,builtIn:true,lockedAnchor:p.id==='bdms3h'||p.id==='bdms4h'}));
  function geometry(photoW,photoH,logoW,logoH,p){
    if(![photoW,photoH,logoW,logoH].every(x=>Number.isFinite(x)&&x>0)) throw Error('Invalid dimensions');
    const width=photoW*(Number(p.referenceWidth)/100)*(Number(p.size)/Number(p.referenceSize)), height=width*logoH/logoW;
    const xInset=p.lockedAnchor?0:photoW*Number(p.horizontal)/100,yInset=photoH*Number(p.vertical)/100;
    const a=p.lockedAnchor?'bottom-center':p.anchor;
    const x=a.endsWith('center')?(photoW-width)/2+xInset:a.endsWith('left')?xInset:photoW-width-xInset;
    const y=a.startsWith('top')?yInset:photoH-height-yInset;
    return {x,y,width,height,alpha:Math.max(0,Math.min(1,Number(p.opacity)/100))};
  }
  function composite(ctx,photo,logo,p){
    ctx.save();ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.drawImage(photo,0,0,ctx.canvas.width,ctx.canvas.height);
    if(logo&&p){const g=geometry(ctx.canvas.width,ctx.canvas.height,logo.naturalWidth||logo.width,logo.naturalHeight||logo.height,p);
      ctx.globalAlpha=g.alpha;ctx.drawImage(logo,g.x,g.y,g.width,g.height);}
    ctx.restore();
  }
  const normalize=s=>s.toLowerCase().replace(/\.[^.]+$/,'').replace(/[^a-z0-9]/g,'');
  const match=(filename,presets)=>presets.find(p=>[p.id,p.name,...(p.aliases||[])].some(a=>normalize(a)===normalize(filename)));
  const api={defaults,geometry,composite,match,normalize};
  if(typeof module!=='undefined'&&module.exports)module.exports=api; else root.WatermarkEngine=api;
})(typeof globalThis!=='undefined'?globalThis:this);
