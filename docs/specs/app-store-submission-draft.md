# App Store Submission Draft — Would You Rather v1.0

Generated 2026-11-30. Sources: `store/ios/listing-final.json`, `store/ios/privacy.md`, `store/ios/iap.md`, `docs/specs/app-store-listing.md`, issue [#265](https://github.com/timfong888/would-you-rather/issues/265).

Submission to App Review waits for Tim's explicit "SUBMIT v1.0" on issue #265. `approved` in `listing-final.json` stays `false` until Tim reviews and sets it.

---

## Field audit

Status key: **FILLED** = live in `listing-final.json` and passes validation · **DRAFTED NOW** = agent-drafted in this PR · **HUMAN-ONLY** = must be entered by Tim in App Store Connect (ASC)

### App Information page

| Field | Value | Source | Status |
|---|---|---|---|
| App Name | Would You Rather? Family Fun (28 chars) | `listing-final.json` / ASC record | FILLED |
| Subtitle | Icebreaker questions & games (28 chars) | D160, issue #265 (2026-11-28) | DRAFTED NOW |
| Primary Category | Entertainment | `docs/specs/app-store-listing.md` §3 | DRAFTED NOW |
| Secondary Category | null (omit at launch) | agent recommendation | DRAFTED NOW |
| Privacy Policy URL | https://www.wouldyourather.fyi/privacy | `listing-final.json` | FILLED |
| Content Rights | Original; no third-party content | `listing-final.json._draft` | DRAFTED NOW |

### Version page (1.0.0)

| Field | Value | Source | Status |
|---|---|---|---|
| Version string | 1.0.0 | set when build is submitted | FILLED |
| What's New | Welcome to Would You Rather. Pick a side, challenge a friend, and see if they chose the same. Eight categories, free to start. (126 chars) | `listing-final.json` / spec §3 | DRAFTED NOW |
| Description | Full text (1,085 chars) | `listing-final.json` | FILLED |
| Keywords | game,icebreaker,road trip,this or that,date night,dilemma,conversation,parents,teens,couples,party (98 chars) | `listing-final.json` | FILLED |
| Promotional Text | Pick a side, then see if your family or friends picked the same. Hundreds of dilemmas, free to start, no account needed. (120 chars) | `listing-final.json` | FILLED |
| Support URL | https://www.wouldyourather.fyi/support | `listing-final.json` | FILLED |
| Marketing URL | https://www.wouldyourather.fyi | `listing-final.json` | FILLED |
| Copyright | 2026 Tim Fong | `listing-final.json` | FILLED |
| Release type | Manual (Tim triggers) | `listing-final.json._draft` | DRAFTED NOW |
| Screenshots 6.9" (1320×2868) | 6 required; none uploaded | spec §2 storyboard | **MISSING** |
| App Preview video | Not required | — | n/a |
| Build | No build attached yet | CI / TestFlight | **MISSING** |

### Age Rating questionnaire (Tim enters in ASC → App Information → Age Rating)

| Question | Answer | Evidence |
|---|---|---|
| Profanity or crude humor | Infrequent/mild | embarrassment and social-blunder questions |
| Alcohol, tobacco or drugs | Infrequent/mild | hl-16, hl-17 (winery/wine cellar) |
| Mature or suggestive themes | Infrequent/mild | 3 Moral Compass dilemmas (cheating, crime) |
| Sexual content or nudity | None | none in 8 shipped categories |
| Horror or fear themes | None | none |
| Cartoon or fantasy violence | None | none |
| Realistic violence | None | none |
| Gambling | None | none |
| Medical or treatment information | None | none |
| Unrestricted web access | No | none |
| User-generated content | No | none |
| Made for Kids | No | adult categories present; general listing |
| In-app purchases | Yes | 17 non-consumable products |
| **Expected rating** | **13+** | computed by Apple from above |

### Pricing and Availability

| Field | Value | Source | Status |
|---|---|---|---|
| Price | Free (Tier 0 / $0.00) | `listing-final.json._draft` | DRAFTED NOW |
| In-app purchases | Yes | `store/ios/iap.md` (17 products) | DRAFTED NOW |
| Availability — territories | United States only | `listing-final.json._draft` | DRAFTED NOW |
| Pre-order | No | — | DRAFTED NOW |
| Paid Apps agreement / banking / tax | n/a — Tim (Account Holder) | ASC → Business | HUMAN-ONLY |

### App Review information

| Field | Value | Source | Status |
|---|---|---|---|
| Contact first name | (Tim entered in ASC, 2026-11-27) | issue #265 comment D153 | HUMAN-ONLY |
| Contact last name | (Tim entered in ASC, 2026-11-27) | issue #265 comment D153 | HUMAN-ONLY |
| Contact phone | (Tim entered in ASC, 2026-11-27) | issue #265 comment D153 | HUMAN-ONLY |
| Contact email | (Tim entered in ASC, 2026-11-27) | issue #265 comment D153 | HUMAN-ONLY |
| Review notes | See `listing-final.json._draft.reviewNotes` (629 chars) | agent draft | DRAFTED NOW |
| Sign-in required | No | privacy design | DRAFTED NOW |
| Attachment | None | — | n/a |

---

## Missing for ship

Ranked by what blocks the submission button in ASC:

1. **Screenshots** — 6 × 6.9" (1320×2868, no alpha) required; none uploaded. Blocks submission. See spec §2 storyboard and `store/ios/README.md`.
2. **Build not attached** — a TestFlight build must be attached to v1.0 before App Review opens. Requires CI/Expo build passing EAS.
3. **Privacy Policy URL content** — `https://www.wouldyourather.fyi/privacy` must accurately disclose PostHog and RevenueCat before Apple reviews it. PR #85 (growth session) is unmerged.
4. **IAP review screenshots (8 adult + pack)** — 9 adult products and pack are `READY_TO_SUBMIT`; 8 have screenshots. Run the upload workflow (`.github/workflows/apple-iap-review-screenshot.yml`) with `apply=true` and Tim's go.
5. **IAP review screenshots (9 kids/teen)** — All 9 kids/teen products exist in ASC (`MISSING_METADATA`; verified 2026-12-01). They need one review screenshot each. PR #304 adds the screenshots; run the upload workflow after it merges.
6. **Paid Apps agreement, banking and tax** — Account Holder action in ASC → Business. Without this, IAP purchases will not complete in production.
7. **App Privacy nutrition label** — Tim enters answers in ASC → App Privacy (see human-only table below). Tim confirmed answers entered 2026-11-27; confirm status is "Published" before submitting.
8. **App Compliance** — Tim answers encryption and export questions in ASC (HTTPS only; `ITSAppUsesNonExemptEncryption: false` already set in `app.json`).
9. **Support URL page** — `https://www.wouldyourather.fyi/support` must load. No `/support` route exists yet; needs a contact email and FAQ.

---

## Human-only: Tim enters in App Store Connect

Never written to this repo. Tim enters these directly.

| Field | Guidance | Where in ASC |
|---|---|---|
| App Review contact | First name, last name, phone, email. Tim confirmed entered (D153, 2026-11-27). Verify before submitting. | ASC → App Store → App Review Information |
| Age Rating questionnaire | Enter answers from the table above. Expected result: 13+. | ASC → App Information → Age Rating |
| App Privacy — Purchases | Purchase History; linked to anonymous app user ID; not for tracking; App Functionality | ASC → App Privacy |
| App Privacy — Identifiers | Device ID (random anonymous ID); linked to user; not for tracking; Analytics + App Functionality | ASC → App Privacy |
| App Privacy — Usage Data | Product Interaction (PostHog + votes); linked to user; not for tracking; Analytics + App Functionality | ASC → App Privacy |
| App Privacy — Location | Coarse Location (country + region, stored with non-kids votes); linked to user; not for tracking; App Functionality | ASC → App Privacy |
| App Privacy — Publish | After entering all answers, tap Publish. Status must show "Published". | ASC → App Privacy |
| App Compliance | Encryption: standard HTTPS only. Select "No" for non-exempt encryption. | ASC → App Store → App Compliance |
| Paid Apps agreement / banking / tax | Required before IAP purchases complete in production. | ASC → Business |
