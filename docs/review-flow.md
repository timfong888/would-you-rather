# PR Review Flow — Write-Side ASC Scripts

PRs that modify write-side App Store Connect scripts require an independent code review to pass before merge.

## Gated PRs

A PR is **gated** when it modifies any of the following scripts:

- `scripts/asc-iap-delete.mjs`
- `scripts/asc-iap-create.mjs`
- `scripts/asc-iap-update.mjs`
- `scripts/asc-iap-review-screenshot.mjs`

## Gate: Independent Review Pass

1. The PR author requests review on the **exact head SHA**.
2. A reviewer — different from the PR author — inspects the diff and posts a verdict on that SHA: `PASS <sha>` or `FAIL <sha>: <reason>`.
3. The PR may only be merged after a `PASS` verdict on the **current** head SHA.
4. If the PR is updated after a `PASS`, the gate resets — a new `PASS` on the new SHA is required.

## Reviewer checklist

- [ ] No key, JWT, or credential ever printed or stored
- [ ] Dry run is the default; `--apply` is an explicit opt-in
- [ ] DELETE and POST calls are guarded by an allowlist or confirm token
- [ ] Read-back after apply confirms the written state
- [ ] Tests cover the new logic paths
