#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
test -f functions/src/job-runner.cjs || { echo 'Run inside watermark-bot repository'; exit 1; }
test -f netlify.toml
npm pkg set 'engines.node=22' 'scripts.check:netlify=node --check netlify/functions/line-webhook.mjs && node --check netlify/functions/process-job-background.mjs && node --check netlify/functions/watermark-image.mjs && node --check netlify/functions/watermark-cleanup.mjs && node --test tests/netlify.test.cjs'
npm install --save --no-audit --no-fund 'firebase-admin@^13.0.0' 'sharp@^0.34.0' @netlify/blobs
npm run check:netlify
echo 'Netlify backend installed. Review git status; no credentials have been added.'
