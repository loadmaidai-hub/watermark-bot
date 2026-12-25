'use strict';

/* ZIP32 STORE: JPEG is already compressed. Browser-compatible, no dependency. */
function crc32(bytes) {
  const table = new Uint32Array(256);
  for (let n=0;n<256;n++) {
    let c=n;
    for(let k=0;k<8;k++) c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);
    table[n]=c>>>0;
  }
  let c=0xffffffff;
  for(let i=0;i<bytes.length;i++) c=table[(c^bytes[i])&255]^(c>>>8);
  return (c^0xffffffff)>>>0;
}

function buildZip(files) {
  if(!Array.isArray(files)||files.length<1||files.length>10) throw Error('Invalid ZIP file count');
  const parts=[],central=[],enc=new TextEncoder();
  let offset=0,centralSize=0,total=0;
  for (const file of files) {
    const data=file.data;
    if(!(data instanceof Uint8Array)||data.length===0||data.length>10_000_000||
      !/^watermark-\d{2}\.jpg$/.test(file.name)) throw Error('Invalid ZIP entry');
    total+=data.length;
    if(total>100_000_000) throw Error('ZIP too large');
    const name=enc.encode(file.name),crc=crc32(data);
    const local=new Uint8Array(30+name.length),l=new DataView(local.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);
    l.setUint16(6,0x0800,true);l.setUint16(12,0x21,true);
    l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);
    l.setUint16(26,name.length,true);local.set(name,30);
    parts.push(local,data);
    const entry=new Uint8Array(46+name.length),e=new DataView(entry.buffer);
    e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);
    e.setUint16(8,0x0800,true);e.setUint16(14,0x21,true);
    e.setUint32(16,crc,true);e.setUint32(20,data.length,true);e.setUint32(24,data.length,true);
    e.setUint16(28,name.length,true);e.setUint32(42,offset,true);entry.set(name,46);
    central.push(entry);centralSize+=entry.length;offset+=local.length+data.length;
  }
  const end=new Uint8Array(22),e=new DataView(end.buffer);
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);
  e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...parts,...central,end],{type:'application/zip'});
}

module.exports={crc32,buildZip};
