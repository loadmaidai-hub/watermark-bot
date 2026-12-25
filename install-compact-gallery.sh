#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 <<'PY'
from pathlib import Path
import json
p=Path("netlify/lib/gallery.cjs")
s=p.read_text()
if "const MAX_GALLERY_IMAGES=10;" not in s or "function directZipUrl(" not in s:
    raise SystemExit("Install 10-photo Direct ZIP v1.4+ first.")
changes=[
    ("""  const rows=[];
  for(let i=0;i<urls.length;i+=2){
    rows.push({type:'box',layout:'horizontal',spacing:'xs',contents:urls.slice(i,i+2).map(u=>({
      type:'image',url:u.preview,flex:1,size:'full',aspectRatio:'4:3',aspectMode:'fit',
      backgroundColor:'#F0F4F8',action:{type:'uri',uri:u.original}
    }))});
  }""",
     """  // Compact mosaic: show every photo but avoid five tall rows of thumbnails.
  const plans={2:[2],3:[3],4:[2,2],5:[2,3],6:[3,3],7:[3,4],8:[4,4],9:[3,3,3],10:[3,3,4]};
  const rows=[];let offset=0;
  for(const count of plans[urls.length]){
    rows.push({type:'box',layout:'horizontal',spacing:'xs',contents:urls.slice(offset,offset+count).map(u=>({
      type:'image',url:u.preview,flex:1,size:'full',aspectRatio:'1:1',aspectMode:'cover',
      backgroundColor:'#F0F4F8',action:{type:'uri',uri:u.original}
    }))});
    offset+=count;
  }"""),
    ("type:'bubble',size:'giga',","type:'bubble',size:'kilo',"),
    ("body:{type:'box',layout:'vertical',spacing:'sm',paddingAll:'12px',contents:[","body:{type:'box',layout:'vertical',spacing:'xs',paddingAll:'8px',contents:["),
    ("{type:'text',text:title,color:'#002D74',weight:'bold',size:'md',wrap:true},",
     "{type:'text',text:(label||'Watermark Bot')+' · '+entries.length+' ภาพ',color:'#002D74',weight:'bold',size:'sm',wrap:true},"),
    ("      {type:'text',text:'ประมวลผลสำเร็จ '+entries.length+' ภาพ',size:'sm',color:'#52647A',align:'center',wrap:true},\n",""),
    ("แตะภาพเพื่อเปิดไฟล์เต็มขนาด","แตะภาพเพื่อดูขนาดจริง"),
    ("label:'ดาวน์โหลดทั้งหมด (ZIP)'","label:'ดาวน์โหลด ZIP'"),
]
for before,after in changes:
    if after and after in s:continue
    if not after and before not in s:continue
    if s.count(before)!=1:raise SystemExit("Unexpected gallery.cjs change; stop and review.")
    s=s.replace(before,after,1)
t=Path("tests/gallery.test.cjs")
tests=t.read_text()
a="thumbnails.every(x=>x.aspectMode==='fit')"
b="thumbnails.every(x=>x.aspectMode==='cover'&&x.aspectRatio==='1:1')"
if b not in tests:
    if tests.count(a)!=1:raise SystemExit("Unexpected gallery.test.cjs change; stop and review.")
    tests=tests.replace(a,b,1)
pkg=Path("package.json")
data=json.loads(pkg.read_text())
build=data.get("scripts",{}).get("check:netlify")
if not isinstance(build,str) or "tests/fast-gallery.test.cjs" not in build:
    raise SystemExit("Install Fast Gallery v1.5 first.")
if not Path("tests/compact-gallery.test.cjs").is_file():raise SystemExit("Extract all files first.")
cmd="node --test tests/compact-gallery.test.cjs"
if cmd not in build:build+=" && "+cmd
data["scripts"]["check:netlify"]=build
p.write_text(s)
t.write_text(tests)
pkg.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
print("Compact Gallery installed. Smaller bubble, up to 3 rows, original full-quality photo links and Direct ZIP unchanged.")
PY
npm run check:netlify
npm test
printf '\nCompact Gallery tests complete. Review git status before committing.\n'
