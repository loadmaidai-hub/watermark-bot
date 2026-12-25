#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
patch=fast-render-v18.patch
if ! test -f "$patch" || ! grep -q 'photoArchiveId' netlify/lib/smart-store.cjs; then
  printf 'Extract the full Fast Render ZIP into your v1.7 project first.\n' >&2
  exit 1
fi
if git apply --reverse --check "$patch" >/dev/null 2>&1; then
  printf 'Fast Render v1.8 is already installed.\n'
elif git apply --check "$patch"; then
  git apply "$patch"
  printf 'Fast Render v1.8 installed. Gallery, Direct ZIP, Unlimited Reply, logos and group unchanged.\n'
else
  printf 'Source differs from expected v1.7. No changes applied. Review with the maintainer.\n' >&2
  exit 1
fi
npm run check:netlify
npm test
printf '\nFast Render tests complete. Review git status before committing.\n'
