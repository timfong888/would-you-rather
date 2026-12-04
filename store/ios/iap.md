# In-app products

**Tranche rule (Tim, 2026-12-03, #238):** positions 1-5 are free; tranche 1 (positions 6-20) unlocks for $1.99; tranche 2 (positions 21-end) unlocks for an additional $1.99 per category. `wyr_premium_all` opens tranche 1 of **every** category, adult and kids alike. This supersedes D22 (#255: single purchase, no tranches).

Created in App Store Connect by hand, or by the **Apple IAP create** workflow (`.github/workflows/apple-iap-create.yml`, input `store/ios/iap-products.json`): dry run by default, writes only with `apply=true` and `confirm=CREATE-13-IAPS`, run only with Tim's go. The create workflow skips ids that exist. Prices are the ones Tim approved on 2026-11-18. Product ids match `lib/tranche-rule.ts` and the RevenueCat Test Store catalog exactly.

**Status as of 2026-12-03:** 17 tranche-1 products EXIST in App Store Connect (`READY_TO_SUBMIT`). 13 tranche-2 products (all categories with >20 questions) are NEW — not yet created. `kids-family` is free and has no product. Midnight Secrets and Deep Desires are excluded from iOS v1 (Tim, 2026-11-18); their products are not listed.

All products are **Non-Consumable**, USD $1.99 (pack: $4.99). Localization: English (US). Family Sharing: off.

### Tranche 1 products (EXISTING in App Store Connect)

| # | Product ID | Display name | Description | Price |
|---|---|---|---|---|
| 1 | `wyr_premium_all` | All Categories Pack | Questions 6-20 of every category | $4.99 |
| 2 | `wyr_unlock_high_life` | The High Life | Unlock all of The High Life | $1.99 |
| 3 | `wyr_unlock_time_traveler` | Time Traveler | Unlock all of Time Traveler | $1.99 |
| 4 | `wyr_unlock_wildest_dreams` | Wildest Dreams | Unlock all of Wildest Dreams | $1.99 |
| 5 | `wyr_unlock_moral_compass` | Moral Compass | Unlock questions 6-20 of Moral Compass | $1.99 |
| 6 | `wyr_unlock_social_blunders` | Social Blunders | Unlock questions 6-20 of Social Blunders | $1.99 |
| 7 | `wyr_unlock_career_climber` | Career Climber | Unlock questions 6-20 of Career Climber | $1.99 |
| 8 | `wyr_unlock_tech_dystopia` | Tech Dystopia | Unlock questions 6-20 of Tech Dystopia | $1.99 |
| 9 | `wyr_unlock_tiny_choices` | Tiny Choices | Unlock questions 6-20 of Tiny Choices | $1.99 |
| 10 | `wyr_unlock_make_believe` | Make-Believe | Unlock questions 6-20 of Make-Believe | $1.99 |
| 11 | `wyr_unlock_giggle_factory` | Giggle Factory | Unlock questions 6-20 of Giggle Factory | $1.99 |
| 12 | `wyr_unlock_road_trip_rally` | Road Trip Rally | Unlock questions 6-20 of Road Trip Rally | $1.99 |
| 13 | `wyr_unlock_dinner_table` | Dinner Table | Unlock questions 6-20 of Dinner Table | $1.99 |
| 14 | `wyr_unlock_heart_to_heart` | Heart to Heart | Unlock questions 6-20 of Heart to Heart | $1.99 |
| 15 | `wyr_unlock_future_me` | Future Me | Unlock questions 6-20 of Future Me | $1.99 |
| 16 | `wyr_unlock_real_talk` | Real Talk | Unlock questions 6-20 of Real Talk | $1.99 |
| 17 | `wyr_unlock_holiday_table` | Holiday Table | Unlock questions 6-20 of Holiday Table | $1.99 |

### Tranche 2 products (NEW — Tim must create before selling)

For App Store Connect: use the **Apple IAP create** workflow with `apply=true` after Tim confirms. Each is `wyr_unlock_<slug>_2`, $1.99.

| # | Product ID | Display name | Positions | Price |
|---|---|---|---|---|
| 18 | `wyr_unlock_moral_compass_2` | Moral Compass: Part 2 | 21-40 | $1.99 |
| 19 | `wyr_unlock_social_blunders_2` | Social Blunders: Part 2 | 21-40 | $1.99 |
| 20 | `wyr_unlock_career_climber_2` | Career Climber: Part 2 | 21-40 | $1.99 |
| 21 | `wyr_unlock_tech_dystopia_2` | Tech Dystopia: Part 2 | 21-40 | $1.99 |
| 22 | `wyr_unlock_tiny_choices_2` | Tiny Choices: Part 2 | 21-30 | $1.99 |
| 23 | `wyr_unlock_make_believe_2` | Make-Believe: Part 2 | 21-41 | $1.99 |
| 24 | `wyr_unlock_giggle_factory_2` | Giggle Factory: Part 2 | 21-55 | $1.99 |
| 25 | `wyr_unlock_road_trip_rally_2` | Road Trip Rally: Part 2 | 21-30 | $1.99 |
| 26 | `wyr_unlock_dinner_table_2` | Dinner Table: Part 2 | 21-47 | $1.99 |
| 27 | `wyr_unlock_heart_to_heart_2` | Heart to Heart: Part 2 | 21-30 | $1.99 |
| 28 | `wyr_unlock_future_me_2` | Future Me: Part 2 | 21-30 | $1.99 |
| 29 | `wyr_unlock_real_talk_2` | Real Talk: Part 2 | 21-30 | $1.99 |
| 30 | `wyr_unlock_holiday_table_2` | Holiday Table: Part 2 | 21-33 | $1.99 |

**Tim's action required before tranche 2 can be sold:** create the 13 NEW products in App Store Connect (dry-run the create workflow first, then `apply=true`). Until then, tranche 2 questions remain locked and the paywall shows "MORE AVAILABLE SOON" for tranche-2 categories.

**RevenueCat re-sync required before this build ships:** tranche-1 entitlements were renamed from `cat_<id>` to `cat_<id>_1`. Run `npm run rc:sync` to create the new entitlement ids and attach the existing `wyr_unlock_<slug>` products to them. Without this step, every tranche-1 purchase is charged but unlocks nothing on the live build.

## Text changes after creation
The create workflow never changes a product that already exists. Text edits to existing products go through the **Apple IAP text update** workflow (`.github/workflows/apple-iap-update.yml`, `scripts/asc-iap-update.mjs`, #252): dry run by default, writes only with `apply=true` and `confirm=UPDATE-IAP-TEXT`, run only with Tim's go. Under the tranche rule (#238), multi-tranche tranche-1 descriptions change to "Unlock questions 6-20 of <category>"; single-tranche descriptions stay "Unlock all of <category>". It changes the en-US name and description only (never price, availability or review state) and skips products that are in review or approved.

## Review screenshot (required per product)
Apple wants a screenshot of the purchase screen for each product, used for review only. They are in `store/ios/iap-review/<productId>.png` (1290x2796, iPhone 6.7"): each category's own paywall at $1.99, and for `wyr_premium_all` the paywall framed on "Or unlock every category · $4.99". They are rendered from the same paywall component in a browser at iPhone size (`scripts/render-iap-review-screenshots.mjs`; no free unlock, approved prices), not captured on an iPhone. If App Review asks for a device capture, replace the files with screenshots from a TestFlight build and re-run the upload with replace=true. Uploaded by the **Apple IAP review screenshots** workflow (`.github/workflows/apple-iap-review-screenshot.yml`): dry run by default, writes only with `apply=true` and `confirm=UPLOAD-IAP-SCREENSHOTS`. Never submits for review.

## Review notes (all products)
`Purchase from the paywall that appears after the free questions in a category. "Or unlock every category" buys the pack. Restore Purchases is on the same screen.`
