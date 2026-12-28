#!/usr/bin/env bash
# Kids play without analytics, identity or tracking.
set -euo pipefail
node_modules/.bin/tsx --tsconfig tests/tsconfig.analytics.json --test tests/analytics/kids-privacy.test.ts tests/analytics/no-identity.test.ts
node_modules/.bin/tsx --test tests/unit/no-tracking.test.ts
