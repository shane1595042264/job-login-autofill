#!/bin/sh
# Build the Chrome Web Store upload: only the files the extension runs.
set -e
cd "$(dirname "$0")"
version=$(sed -n 's/.*"version": "\(.*\)".*/\1/p' manifest.json)
out="dist/job-login-autofill-$version.zip"
mkdir -p dist
rm -f "$out"
zip -qr "$out" manifest.json *.js *.html *.css icons sites -x "*.DS_Store"
echo "$out"
