# Story verification

Each covered User Story has a script, `verification/verify-<story-slug>.sh`, that runs the story's checks. This follows
the shared [verification contract](https://github.com/timfong888/orchestrator/blob/main/docs/verification-contract.md);
`scripts/run-verifications.sh` is a copy of the orchestrator's runner.

```bash
npm ci
bash scripts/run-verifications.sh .
```

The runner runs every script and fails if any fails or if there are none. CI runs it in the `verification` job of
`.github/workflows/unit.yml`. A script needs no credentials.

A story with no script here is not covered. When you add a User Story, add its script and a row below.

## Story scripts

| Script | Story |
| --- | --- |
| `verify-question-bank.sh` | Question bank: unique ids, free-tier rules, kids tone, edge mirror in sync |
| `verify-seo-pages.sh` | SEO pages, routes, rewrites, sitemap and robots agree |
| `verify-attribution.sh` | A visit is credited to the right channel; activation counts correctly (#52) |
| `verify-kids-privacy.sh` | Kids play without analytics, identity or tracking |
| `verify-category-unlock.sh` | A player buys a locked category and keeps access to it |
| `verify-skip-question.sh` | A player can skip a question before answering it (#545) |

## Command inventory

| Command | Where else it runs | Story scripts |
| --- | --- | --- |
| `npm test` (unit and analytics) | `unit.yml`, `unit` job (required) | kids privacy, category unlock and skip run a subset |
| `npm run test:component` (Jest) | no other workflow | `verify-skip-question.sh` |
| `npm run verify:data` | `unit.yml`, `verify-data` job | `verify-question-bank.sh` |
| `npm run verify:seo` | `build:web`, with `--dist` | `verify-seo-pages.sh` (source checks only) |
| `npm run verify:attribution` | `build:web` | `verify-attribution.sh` |
| `node --test scripts/asc-ready.test.mjs` | `unit.yml`, `unit` job | none: release tooling |
| `node scripts/check-tsc-baseline.mjs` | `unit.yml`, `unit` job | none: not tied to one story |
| `node .github/scripts/osv-open-issues.test.mjs` | `unit.yml`, `osv-script` job | none: repository tooling |
| `node scripts/test-ignore-command.mjs` | `unit.yml`, `ignore-cmd` job | none: repository tooling |
| `node scripts/check-web-build.mjs` | `build:web` | none: needs deploy configuration |
| `python3 scripts/test_render_header_assets.py` | no workflow | none: store artwork, needs Pillow |
| `.maestro/*.yaml` flows | `ios-simulator-smoke.yml` | none: needs a macOS simulator |
| `tests/browserless/*.mjs` | no workflow | none: need a served web build and Playwright |
