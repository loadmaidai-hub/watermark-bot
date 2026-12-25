#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
patch=unlimited-reply-v17.patch
if ! test -f "$patch" || ! test -f tests/compact-gallery.test.cjs; then
  printf 'Extract the entire Unlimited Reply ZIP into your v1.6 project first.\n' >&2
  exit 1
fi
if git apply --reverse --check "$patch" >/dev/null 2>&1; then
  printf 'Unlimited Reply is already installed.\n'
elif git apply --check "$patch"; then
  git apply "$patch"
  printf 'Unlimited Reply v1.7 installed. Authorized group, secrets, logos and Gallery/ZIP settings unchanged.\n'
else
  printf 'Source differs from expected v1.6. No changes applied. Review with the maintainer.\n' >&2
  exit 1
fi
npm run check:netlify
npm test
printf '\nUnlimited Reply tests complete. Review git status before committing.\n'
