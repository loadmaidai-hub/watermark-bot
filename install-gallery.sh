#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# Patch only the deployed Netlify background worker and existing check script.
# Preserve netlify.toml, dependencies, secrets, Firebase Hosting and prior fixes.
python3 <<'PY'
from pathlib import Path
import json
worker = Path("netlify/functions/process-job-background.mjs")
pkg = Path("package.json")
required = ["netlify/lib/gallery.cjs", "netlify/lib/gallery-zip.cjs", "netlify/lib/gallery-client.cjs",
            "netlify/functions/watermark-gallery.mjs", "tests/gallery.test.cjs"]
for name in required:
    if not Path(name).is_file():
        raise SystemExit("Missing file: "+name)
s = worker.read_text()
changes = [
    ("import imageLib from '../../functions/src/watermark.cjs';",
     "import imageLib from '../../functions/src/watermark.cjs';\nimport galleryLib from '../lib/gallery.cjs';"),
    ("    const cache=new Map();",
     "    const galleryLine=galleryLib.withGalleryReplies(line,{base:origin(process.env),secret:secret(process.env,'WM_IMAGE_SECRET',32),label:job.command.slice(1).toUpperCase()});\n    const cache=new Map();"),
    ("      store,line,loadPreset,allowPush:false,replyBudgetMs:45000,",
     "      store,line:galleryLine,loadPreset,allowPush:false,replyBudgetMs:45000,"),
]
for before, after in changes:
    if after in s:
        continue
    if s.count(before) != 1:
        raise SystemExit("Worker has unexpected changes; please review before applying gallery patch.")
    s = s.replace(before, after, 1)
data = json.loads(pkg.read_text())
check = data.get("scripts",{}).get("check:netlify")
if not isinstance(check,str) or "tests/netlify.test.cjs" not in check:
    raise SystemExit("Expected existing check:netlify script; please review package.json.")
if "node --check netlify/functions/watermark-gallery.mjs" not in check:
    check += " && node --check netlify/functions/watermark-gallery.mjs"
if "node --test tests/gallery.test.cjs" not in check:
    check += " && node --test tests/gallery.test.cjs"
data["scripts"]["check:netlify"] = check
worker.write_text(s)
pkg.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
print("Grouped Gallery installed. Existing Netlify configuration and secrets unchanged.")
PY
npm run check:netlify
npm test
printf '\nGallery tests complete. Review git status before committing.\n'
