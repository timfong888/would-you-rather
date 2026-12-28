#!/usr/bin/env bash
# #545: a player can skip a question before answering it.
set -euo pipefail
node_modules/.bin/tsx --test tests/unit/skip-behavior.test.ts
npm run test:component
