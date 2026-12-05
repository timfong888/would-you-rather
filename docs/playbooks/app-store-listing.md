# App Store listing playbook

**Status:** living document — updated with every merged PR that touches the store listing.  
**App:** `6836653723` (Would You Rather? Family Fun)  
**Last updated:** 2026-12-02

This playbook is one table row per App Store field or asset. For each row:
- **Source** — where the value lives in this repo
- **Workflow** — which GitHub Actions workflow writes or reads it
- **Verify** — how to confirm the current ASC state
- **API-able** — whether the field can be set via the ASC API (yes/no/partial)

---

## Text fields

| Field | ASC path | Source | Workflow | Verify | API-able |
|---|---|---|---|---|---|
| App name | App Information → Name | `store/ios/listing-final.json` `appInfo.name` | `apple-metadata.yml` (dry run → apply) | `apple-ops.yml` action=`listing` | ✅ |
| Subtitle | App Information → Subtitle | `store/ios/listing-final.json` `appInfo.subtitle` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| Privacy policy URL | App Information → Privacy Policy URL | `store/ios/listing-final.json` `appInfo.privacyPolicyUrl` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| Description | Version → Description | `store/ios/listing-final.json` `version.description` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| Keywords | Version → Keywords | `store/ios/listing-final.json` `version.keywords` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| Promotional text | Version → Promotional Text | `store/ios/listing-final.json` `version.promotionalText` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| Support URL | Version → Support URL | `store/ios/listing-final.json` `version.supportUrl` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| Marketing URL | Version → Marketing URL | `store/ios/listing-final.json` `version.marketingUrl` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| Copyright | Version → Copyright | `store/ios/listing-final.json` `version.copyright` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |
| What's New | Version → What's New | `store/ios/listing-final.json` `version.whatsNew` | `apple-metadata.yml` | `apple-ops.yml` action=`listing` | ✅ |

**To update text:** edit the JSON, set `approved: true`, then dispatch `apple-metadata.yml` with `apply=true`.

---

## Build and icon

| Field | ASC path | Source | Workflow | Verify | API-able |
|---|---|---|---|---|---|
| Selected build (App Store icon) | App Store Version → Build | `--build` input to workflow | `apple-version.yml` action=`set-build` | `apple-version.yml` action=`versions` | ✅ |
| Build binary | Xcode / EAS upload | `github.com/timfong888/would-you-rather` iOS build | `apple-upload.yml` / `wyr-ios-testflight.yml` | `apple-ops.yml` action=`builds` | ✅ upload only |

**To fix the icon:** dispatch `apple-version.yml` with `action=set-build`, `build_id=<id>`, `apply=true`. Read-back confirms.  
**To find the right build id:** dispatch `apple-ops.yml` action=`builds` or action=`build-icon`.

---

## Screenshots

| Asset | ASC path | Source | Workflow | Verify | API-able |
|---|---|---|---|---|---|
| 6.9" iPhone screenshots (6×) | iOS Version → Screenshots → 6.9" | `store/ios/screenshots/iphone-6.9/*.png` | `apple-screenshots-69.yml` (dry run → apply) | `apple-screenshots-69.yml` apply=true (read-back) | ✅ |

**To replace screenshots:** dispatch `apple-screenshots-69.yml` with `apply=true, replace=true`.  
Read-back prints: file name, delivery state, checksum for each shot.

---

## Categories

| Field | ASC path | Source | Workflow | Verify | API-able |
|---|---|---|---|---|---|
| Primary category | App Information → Primary Category | `store/ios/listing-final.json` `categories.primaryCategoryId` | `apple-categories.yml` action=`set-categories` | `apple-categories.yml` action=`set-categories` (dry run) | ✅ |
| Primary subcategory 1 | App Information → Primary Subcategory | `store/ios/listing-final.json` `categories.primarySubcategoryOneId` | `apple-categories.yml` | same | ✅ |
| Secondary category | App Information → Secondary Category | `store/ios/listing-final.json` `categories.secondaryCategoryId` | `apple-categories.yml` | same | ✅ |

**Current decision (2026-12-02):** `GAMES` / `GAMES_TRIVIA` / `ENTERTAINMENT`. Requires `categories.approved: true` before apply.  
**To verify valid IDs first:** dispatch `apple-categories.yml` action=`list` and action=`list-subcategories category_id=GAMES`.

---

## Review information

| Field | ASC path | Source | Workflow | Verify | API-able |
|---|---|---|---|---|---|
| Review contact (name, phone, email) | Version → Review Information | `store/ios/listing-final.json` `reviewContact` | `apple-review-info.yml` action=`set` | `apple-review-info.yml` action=`read` | ✅ |
| Review notes | Version → Review Notes | `store/ios/listing-final.json` `reviewContact.reviewNotes` | `apple-review-info.yml` action=`set` | `apple-review-info.yml` action=`read` | ✅ |
| IAP review screenshot | In-App Purchase → Review Screenshot | `store/ios/iap-review-screenshot/` | `apple-iap-review-screenshot.yml` | `apple-ops.yml` action=`iap-screenshots` | ✅ |

**To set review contact:** fill `contactPhone` and `contactEmail` in `listing-final.json` → `reviewContact`, set `approved:true`, dispatch `apple-review-info.yml` with `action=set, apply=true`.

---

## Age rating

| Field | ASC path | Source | Workflow | Verify | API-able |
|---|---|---|---|---|---|
| Age rating questionnaire | App Information → Age Rating | `store/ios/listing-final.json` `ageRating` | `apple-age-rating.yml` action=`set` | `apple-age-rating.yml` action=`read` | ✅ |

**Expected result: 13+.** Values already staged in `listing-final.json`. Set `ageRating.approved:true`, dispatch `apple-age-rating.yml` with `action=set, apply=true`.

---

## Pricing and availability

| Field | ASC path | Source | Workflow | Verify | API-able |
|---|---|---|---|---|---|
| Pricing tier | Pricing and Availability → Price | `_draft.pricing.tier: "0"` (Free) | ❌ **Tim enters manually** (one-time) | ASC UI | ✅ but excluded per safety limits |
| Territories | Pricing and Availability → Availability | `_draft.territories: ["US"]` | ❌ **Tim enters manually** (one-time) | ASC UI | ✅ but excluded per safety limits |
| Release type | Pricing and Availability → Version Release | `_draft.releaseType: "MANUAL"` | ❌ **Tim enters manually** | ASC UI | ✅ PATCH appStoreVersion |

> Agent never touches pricing. Tim sets these once at first submission.

---

## App Privacy (nutrition labels)

| Item | Workflow | API-able |
|---|---|---|
| Privacy nutrition label questionnaire | ❌ **Tim enters manually** | ❌ No API |

> Apple has no API for App Privacy answers. Tim fills these in ASC → App Privacy.

---

## Ready report

Run `apple-ready.yml` at any time to see what is still missing:

```
=== Ready report  app 6836653723  version 1.0 (PREPARE_FOR_SUBMISSION) ===
[ OK ] Build                       build 24 selected, icon present
[MISS] Screenshots                 0/6 COMPLETE in APP_IPHONE_69
[ OK ] Listing text                all required fields set
[MISS] Review contact              missing: contactFirstName, contactEmail
[ OK ] IAP review screenshots      1 IAP(s) all have COMPLETE review screenshot
---
2 items need attention before submission.
```

---

## Promotional artwork / product page header

| Asset | File | Placement | API-able |
|---|---|---|---|
| Header 21:9 | `store/ios/header/header-21x9-3840x1646.png` | Header only (iOS 27+) | ❌ Tim uploads manually |
| Search 3:2 | `store/ios/header/search-3x2-3840x2560.png` | Search Results only | ❌ Tim uploads manually |
| **Universal 16:9** ★ | `store/ios/header/universal-16x9-5244x2950.png` | Header + Search Results | ❌ Tim uploads manually |

**Logo:** Concept E — two-bubbles mark on deep navy, sourced from `design/icon/_renders/two-bubbles-default-1024.png`. Regenerate with `scripts/render-header-assets.py`.

**Recommended upload: Universal 16:9** — one file fills both Header and Search Results placements.

The ASC REST API has **no endpoint for promotional artwork**. Manual path: ASC → Your App → App Store tab → Promotional Artwork → Upload the PNG.

Header images are validated by `scripts/check-header-assets.py` (safe-area check). Annotated previews at `docs/references/header-artwork-review/`.

---

## Submission preparation (automated)

Run these workflows in order before Tim submits for review.

| # | Step | Workflow | Input |
|---|---|---|---|
| 1 | Validate all assets (screenshots + header) | `apple-submission-preflight.yml` | dispatch, no inputs |
| 2 | Upload 6.9" screenshots | `apple-screenshots-69.yml` | `apply=true, replace=true` |
| 3 | Set listing text | `apple-metadata.yml` | `apply=true` (requires `approved:true` in JSON) |
| 4 | Set categories | `apple-categories.yml` | `action=set-categories, apply=true` |
| 5 | Set age rating | `apple-age-rating.yml` | `action=set, apply=true` |
| 6 | Set review contact | `apple-review-info.yml` | `action=set, apply=true` |
| 7 | Upload IAP review screenshots | `apple-iap-review-screenshot.yml` | `apply=true, confirm=UPLOAD-IAP-SCREENSHOTS` |
| 8 | Confirm ready | `apple-ready.yml` | dispatch — all checks must be green |

The preflight (`apple-submission-preflight.yml`) also runs automatically on every push to main that touches `store/ios/screenshots/` or `store/ios/header/`.

---

## Needs Tim's hands, once

These items have no API or are excluded from agent automation. Each is needed before first submission.

| # | Item | Where in ASC | Link |
|---|---|---|---|
| 1 | **Review contact** (phone + email in listing-final.json, then `apple-review-info.yml`) | Version → Review Information | [Open ASC](https://appstoreconnect.apple.com/apps/6836653723/distribution/ios/version/inflight) |
| 2 | **Age rating** (set `ageRating.approved:true`, then `apple-age-rating.yml`) | App Information → Age Rating | [Open ASC](https://appstoreconnect.apple.com/apps/6836653723/distribution/info) |
| 3 | **App Privacy nutrition labels** | App Privacy tab | [Open ASC](https://appstoreconnect.apple.com/apps/6836653723/distribution/privacy) |
| 4 | **Pricing: set Free (Tier 0)** | Pricing and Availability | [Open ASC](https://appstoreconnect.apple.com/apps/6836653723/distribution/pricing) |
| 5 | **Territories: US** | Pricing and Availability → Availability | [Open ASC](https://appstoreconnect.apple.com/apps/6836653723/distribution/pricing) |
| 6 | **Promotional artwork** (upload store/ios/header/ PNGs) | App Store tab → Promotional Artwork | [Open ASC](https://appstoreconnect.apple.com/apps/6836653723/distribution/info) |
| 7 | **Agreements, Tax and Banking** | Business → Agreements | [Open ASC](https://appstoreconnect.apple.com/agreements) |
| 8 | **Submit for review** (Tim's word only) | Submit for Review button | [Open ASC](https://appstoreconnect.apple.com/apps/6836653723/distribution/ios/version/inflight) |

> Items 1–5 can be done in any order before submission. Item 6 waits for the agent to reach `apple-ready.yml` with all checks green and Tim to give the word.

---

## Update log

| Date | Change | PR |
|---|---|---|
| 2026-12-02 | Created playbook | [PR #368](https://github.com/timfong888/would-you-rather/pull/368) |
| 2026-12-02 | Review contact + age rating now automated; added promotional artwork section | [PR #370](https://github.com/timfong888/would-you-rather/pull/370) |
