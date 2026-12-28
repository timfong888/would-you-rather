#!/usr/bin/env bash
# SEO pages, routes, rewrites, sitemap and robots agree.
set -euo pipefail
# verify:seo reads the generated sitemap, as in build:web; restore the committed copy afterwards.
backup=$(mktemp)
cp public/sitemap.xml "$backup"
trap 'cp "$backup" public/sitemap.xml; rm -f "$backup"' EXIT
npm run generate:sitemap
npm run verify:seo
