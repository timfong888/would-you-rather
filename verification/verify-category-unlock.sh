#!/usr/bin/env bash
# A player buys a locked category and keeps access to it.
set -euo pipefail
node_modules/.bin/tsx --test tests/unit/access.test.ts tests/unit/purchases-core.test.ts tests/unit/purchases-web-core.test.ts tests/unit/unlock-loop.test.ts tests/unit/unlock-routes-551.test.ts
