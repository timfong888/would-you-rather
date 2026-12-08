# iOS simulator smoke test (Maestro + XCUITest, GitHub macOS runner)

Issue #199. Replaces "install the TestFlight build and click through it" for the basics.

Workflow: `.github/workflows/ios-simulator-smoke.yml`. Flows: `.maestro/*.yaml`. XCUITest: `ios-tests/WouldYouRatherUITests.swift`.

## How it runs
1. `expo prebuild --platform ios`, then `pod install`, then `scripts/add_uitest_target.rb` (adds `WouldYouRatherUITests` target using the xcodeproj gem already installed by CocoaPods).
2. `xcodebuild -configuration Release -sdk iphonesimulator` builds the app. A Release build embeds the JS bundle, so no Metro server is needed.
3. Boot an iPhone simulator, install the `.app`, run the three named Maestro flows.
4. `xcodebuild test -scheme "$SCHEME" -configuration Release` runs the XCUITest suite on the same simulator. Navigation/paywall/parental-gate tests run unconditionally; purchase-simulation tests skip via `XCTSkip` when `EXPO_PUBLIC_RC_IOS_KEY` is absent (the workflow passes `TEST_RUNNER_PURCHASE_TESTS_ENABLED=1` only when the secret is set).
5. Upload screenshots, the JUnit report, the XCResult bundle, and the last simulator frame as the artifact `smoke-report` (kept 14 days).

Runs on pull requests that touch app code (`app/`, `components/`, `constants/`, `contexts/`, `hooks/`, `lib/`, `store/`,
`assets/`, `app.json`, `package*.json`, `.maestro/`) and on manual dispatch (Actions tab, "iOS simulator smoke").

## What it covers

### Maestro flows (`.maestro/`)
- Launch to the home screen (cold start, embedded bundle).
- Grown-ups | With kids switch, both directions.
- `/kids` renders; an age chip filters the list.
- Open a kids category, tap a locked question, and the parental gate ("Grown-ups only") appears.
  A wrong answer does not pass the gate and shows no buy button.
- Adult category (Time Traveler, premium): tap a locked question and the paywall UI appears (PREMIUM ACCESS, buy button, Restore). The buy button is never tapped.
- Free question smoke (`free-play-smoke.yaml`): navigate to Time Traveler → PLAY ALL → first free question renders "WOULD YOU RATHER".

### XCUITest suite (`ios-tests/WouldYouRatherUITests.swift`)
- `testLaunch` — home screen visible after cold start.
- `testCategoryOpens` — adult category shows PLAY ALL.
- `testFreeQuestionRenders` — free question screen shows the WOULD YOU RATHER prompt.
- `testParentalGateRejectsWrongAnswer` — kids gate rejects a wrong answer and suppresses the buy button.
- `testAdultPaywallVisible` — paywall appears on a locked adult question.
- `testSimulatedPurchaseUnlocksCategory` _(skipped without RC key)_ — `SKTestSession` injects a successful purchase; lock icons disappear within 10 s.
- `testRestorePurchasesRecovery` _(skipped without RC key)_ — pre-seeded transaction restores after Restore Purchases.

## Enabling purchase-simulation tests
Add `EXPO_PUBLIC_RC_IOS_KEY` to the repository or environment secrets and pass it into the workflow's `env` block. The app will initialize RevenueCat; `SKTestSession` will inject purchases without a payment sheet; and the two skipped tests will run.

## What it cannot cover (stays manual on a real device)
- Real Apple payment sheet confirmation (Apple blocks all automation tools from interacting with it).
- Real sandbox purchases and Restore with a live Apple ID, Ask to Buy.
- RevenueCat dashboard `is_sandbox: true` check (manual step AC-6 from issue #390).
- Background and lock-screen audio, haptics, share sheets, universal links, push.
- Anything that needs the network backend (votes, results): the build points at no deployment keys.
- Real-device performance, the App Store build's signing and entitlements (this is a simulator, unsigned build).
- Whether the app is correct on the iOS version users run: the job boots the simulator runtime that matches the runner's Xcode SDK.

## Kids-route rule
No tracking and no persisted IDs on kids routes still holds: the CI build sets no analytics key (`EXPO_PUBLIC_POSTHOG_KEY`
is unset), so nothing is sent from any route. It does not replace `tests/browserless/kids-no-tracking.mjs`.

## Security
No secrets anywhere in the workflow, `permissions: contents: read`, `pull_request` only (never `pull_request_target`),
SHA-pinned actions, concurrency group, 45-minute timeout. Fork PRs can run it (public repo, no secrets exist to steal).

## Cost
Public repo: standard GitHub-hosted runners, macOS included, are free. If the repo goes private it bills the macOS
runner per minute. The figure used here is **$0.062 per minute** for the standard 3/4-core macOS runner, from the search
excerpt of GitHub's [runner pricing page](https://docs.github.com/en/billing/reference/actions-runner-pricing); the
page itself could not be opened from the build environment, and the included-minutes allowance per plan was not confirmed.
Billable minutes are rounded up per job.

Measured on `macos-15`: a green run takes about **20 to 23 minutes** wall clock (3 green runs) (prebuild and pods about 3, xcodebuild Release about 9,
simulator first boot about 1, two flows about 4). At $0.062 per minute that is roughly **$1.25 to $1.45 per run** if the repo were private.

## PR checklist (app changes)
Before asking for a TestFlight build to click through:
1. The `iOS simulator smoke (Maestro)` check is green on the PR (it runs by itself for app code; or run it from the Actions tab).
2. Changed a screen or label a flow relies on? Update `.maestro/*.yaml` in the same PR. Flows match visible text or the
   accessibility label, and a `Pressable` with an `accessibilityLabel` hides its child text from Maestro.
3. Still manual on a real device, every time it applies: real and sandbox purchases, Restore, Ask to Buy, background and
   lock-screen audio, share sheets and universal links.

Decision (issue #199, 2026-11-24): the GitHub macOS runner is the smoke test. An EAS Workflow + Maestro variant built fine but
Maestro could not see the home controls on the EAS-built binary (draft PR #218, parked). Revisit with a look at the failure
screenshot in the Expo dashboard if CI time ever matters.

## Editing a flow
Maestro matches visible text or the accessibility label, case-insensitively, as a regex. Run locally with
`maestro test .maestro/kids-smoke.yaml` against a simulator that has the app installed.

## Known runner flake: Maestro driver startup (issue #220)

On some runs the XCTest driver never starts and Maestro exits with `iOS driver not ready in time` (nothing ran against the app).
The `Run Maestro flows` step retries the flows **once**, and only when that exact message is in the first run's output
(it logs a `::warning::` annotation when it does). Any other failure, including a real flow failure, fails the job on the first run.
Both runs are kept in the artifact as `maestro-out/run-1.log` and `run-2.log`. Count how often the warning appears in #220 before
deciding whether to raise `MAESTRO_DRIVER_STARTUP_TIMEOUT` as well.
