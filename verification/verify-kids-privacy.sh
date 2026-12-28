#!/usr/bin/env bash
# Kids play without analytics, identity or tracking.
set -euo pipefail
npx tsx --tsconfig tests/tsconfig.analytics.json --test tests/analytics/kids-privacy.test.ts tests/analytics/no-identity.test.ts
npx tsx --test tests/unit/no-tracking.test.ts
