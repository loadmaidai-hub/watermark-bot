#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 <<'PY'
from pathlib import Path
import json
p=Path("netlify/lib/gallery.cjs")
s=p.read_text()
if "const MAX_GALLERY_IMAGES=10;" not in s:
    raise SystemExit("Install 10-photo Gallery v1.3 first.")
changes=[
    ("function verifyGallery(url,secret,now=Date.now()){", """function directZipUrl(entries,base,secret,now=Date.now()){
  const u=new URL(galleryUrl(entries,base,secret,now));
  u.pathname='/.netlify/functions/watermark-zip';
  // Download through the device browser rather than an intermediate HTML page.
  u.searchParams.set('openExternalBrowser','1');
  if(u.toString().length>1000)throw Error('ZIP URL exceeds LINE URI limit');
  return u.toString();
}
function verifyGallery(url,secret,now=Date.now()){"""),
    ("uri:galleryUrl(entries,base,secret,now)", "uri:directZipUrl(entries,base,secret,now)"),
    ("function galleryHtml(entries,base,secret,nonce){", "function galleryHtml(entries,base,secret,nonce,large=false){"),
    ("ภาพพร้อมดาวน์โหลด ${entries.length} ภาพ</p></header>",
     "ภาพพร้อมดาวน์โหลด ${entries.length} ภาพ</p>${large?'<p>ไฟล์ชุดนี้มีขนาดเกินขีดจำกัดการดาวน์โหลดตรง กรุณากดดาวน์โหลด ZIP ด้านล่างเพื่อรับภาพคุณภาพเดิมทั้งหมด</p>':''}</header>"),
    ("galleryHtml(entries,base,secret,nonce),{headers}", "galleryHtml(entries,base,secret,nonce,new URL(req.url).searchParams.get('large')==='1'),{headers}"),
    ("withGalleryReplies,galleryUrl,verifyGallery,", "withGalleryReplies,galleryUrl,directZipUrl,verifyGallery,"),
]
for before,after in changes:
    if after in s: continue
    if s.count(before)!=1: raise SystemExit("Unexpected gallery.cjs change; stop and review.")
    s=s.replace(before,after,1)
t=Path("tests/ten-photos.test.cjs")
tests=t.read_text()
a="const res=galleryResponse(new Request(url),opts);"
b="const res=galleryResponse(new Request(galleryUrl(e,base,secret,now)),opts);"
if b not in tests:
    if tests.count(a)!=1: raise SystemExit("Unexpected ten-photos test change; stop and review.")
    tests=tests.replace(a,b,1)
pkg=Path("package.json")
data=json.loads(pkg.read_text())
build=data.get("scripts",{}).get("check:netlify")
if not isinstance(build,str) or "tests/ten-photos.test.cjs" not in build:
    raise SystemExit("Missing 10-photo build check")
files=["netlify/functions/watermark-zip.mjs","netlify/lib/direct-zip.cjs","tests/direct-zip.test.cjs"]
for name in files:
    if not Path(name).is_file(): raise SystemExit("Extract all files first: "+name)
for cmd in ["node --check netlify/functions/watermark-zip.mjs","node --check netlify/lib/direct-zip.cjs","node --test tests/direct-zip.test.cjs"]:
    if cmd not in build: build+=" && "+cmd
data["scripts"]["check:netlify"]=build
p.write_text(s)
t.write_text(tests)
pkg.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
print("Direct ZIP installed; existing image quality, expiry, Gallery, credentials and Push permissions unchanged.")
PY
npm run check:netlify
npm test
printf '\nDirect ZIP tests complete. Review git status before committing.\n'
