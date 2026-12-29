#!/bin/bash
# Vercel ignoreCommand: exit 1 = build, exit 0 = skip.
# Moved out of vercel.json because ignoreCommand is limited to 256 characters.
[ -z "$VERCEL_GIT_PREVIOUS_SHA" ] && exit 1
git diff --quiet "$VERCEL_GIT_PREVIOUS_SHA" "$VERCEL_GIT_COMMIT_SHA" -- app/ components/ hooks/ lib/ constants/ api/ contexts/ public/ assets/ package.json package-lock.json vercel.json scripts/vercel-ignore.sh babel.config.js tsconfig.json metro.config.js app.json expo-env.d.ts || exit 1
