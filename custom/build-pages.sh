#!/bin/sh
# Build the portal for static hosting. Usage: custom/build-pages.sh [/sub-path/]
# Output: custom/site/ (gitignored). GitHub Pages: publish that folder (it has 404.html and .nojekyll).
# Cloudflare Pages: publish it too; add a `_redirects` file with `/* /index.html 200` if you want proper 200 answers.
set -eu
cd "$(dirname "$0")/.."
BASE="${1:-/}"
PORTAL_BASE="$BASE" bun run build:portal
rm -rf custom/site
mkdir -p custom/site
cp -R apps/portal/dist/. custom/site/
cp custom/site/index.html custom/site/404.html   # unknown paths (source URLs) fall back to the app
touch custom/site/.nojekyll
echo "built custom/site for base $BASE"
