# In-app products

**Tranche rule (Tim, 2026-12-03, #238):** positions 1-5 are free; tranche 1 (positions 6-20, 15 questions) unlocks for $1.99; tranche 2 (positions 21-35, 15 questions) unlocks for an additional $1.99 per category. Questions beyond position 35 are held for a future tranche 3. `wyr_premium_all` opens tranche 1 of **every** category, adult and kids alike. This supersedes D22 (#255: single purchase, no tranches).

Created in App Store Connect by hand, or by the **Apple IAP create** workflow (`.github/workflows/apple-iap-create.yml`, input `store/ios/iap-products.json`): dry run by default, writes only with `apply=true` and `confirm=CREATE-16-IAPS`, run only with Tim's go. The create workflow skips ids that exist. Prices are the ones Tim approved on 2026-11-18. Product ids match `lib/tranche-rule.ts` and the RevenueCat Test Store catalog exactly.

**Status as of 2026-12-05:** 17 tranche-1 products EXIST in App Store Connect (`READY_TO_SUBMIT`). 16 tranche-2 products (all 16 categories now have ≥35 questions) are NEW — not yet created. `kids-family` is free and has no product. Midnight Secrets and Deep Desires are excluded from iOS v1 (Tim, 2026-11-18); their products are not listed.

**Review screenshots (2026-12-05):** 33 PNGs committed to `store/ios/iap-review/` — 17 tranche-1 and 16 tranche-2. The 16 tranche-2 PNGs are **placeholder copies of their tranche-1 counterparts** and must not be uploaded until real captures replace them (the 16 tranche-2 products in `iap-products.json` carry `"reviewShot": "device"` to block the upload script from including them). To replace them: run `npm install && npm run build:web`, then `node scripts/render-iap-review-screenshots.mjs --t2-sellable`. That renders all 16 tranche-2 shots — including the 9 young-category products — by building a patched dist with `SELLABLE_YOUNG_TRANCHES=true`, `FREE_UNLOCK=true`, and the `k<=2` sellable condition. After committing the new PNGs, remove `"reviewShot": "device"` from the 16 tranche-2 entries in `iap-products.json`.

All products are **Non-Consumable**, USD $1.99 (pack: $4.99). Localization: English (US). Family Sharing: off.

### Tranche 1 products (EXISTING in App Store Connect)

| # | Category | Product ID | Positions | Price |
|---|---|---|---|---|
| 1 | All (pack) | [`wyr_premium_all`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_premium_all.png) | 6-20 all categories | $4.99 |
| 2 | The High Life | [`wyr_unlock_high_life`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_high_life.png) | 6-20 | $1.99 |
| 3 | Moral Compass | [`wyr_unlock_moral_compass`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_moral_compass.png) | 6-20 | $1.99 |
| 4 | Social Blunders | [`wyr_unlock_social_blunders`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_social_blunders.png) | 6-20 | $1.99 |
| 5 | Time Traveler | [`wyr_unlock_time_traveler`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_time_traveler.png) | 6-20 | $1.99 |
| 6 | Career Climber | [`wyr_unlock_career_climber`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_career_climber.png) | 6-20 | $1.99 |
| 7 | Tech Dystopia | [`wyr_unlock_tech_dystopia`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_tech_dystopia.png) | 6-20 | $1.99 |
| 8 | Wildest Dreams | [`wyr_unlock_wildest_dreams`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_wildest_dreams.png) | 6-20 | $1.99 |
| 9 | Tiny Choices | [`wyr_unlock_tiny_choices`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_tiny_choices.png) | 6-20 | $1.99 |
| 10 | Make-Believe | [`wyr_unlock_make_believe`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_make_believe.png) | 6-20 | $1.99 |
| 11 | Giggle Factory | [`wyr_unlock_giggle_factory`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_giggle_factory.png) | 6-20 | $1.99 |
| 12 | Road Trip Rally | [`wyr_unlock_road_trip_rally`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_road_trip_rally.png) | 6-20 | $1.99 |
| 13 | Dinner Table | [`wyr_unlock_dinner_table`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_dinner_table.png) | 6-20 | $1.99 |
| 14 | Heart to Heart | [`wyr_unlock_heart_to_heart`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_heart_to_heart.png) | 6-20 | $1.99 |
| 15 | Future Me | [`wyr_unlock_future_me`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_future_me.png) | 6-20 | $1.99 |
| 16 | Real Talk | [`wyr_unlock_real_talk`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_real_talk.png) | 6-20 | $1.99 |
| 17 | Holiday Table | [`wyr_unlock_holiday_table`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_holiday_table.png) | 6-20 | $1.99 |

### Tranche 2 products (NEW — Tim must create before selling)

For App Store Connect: use the **Apple IAP create** workflow with `apply=true` after Tim confirms. Each is `wyr_unlock_<slug>_2`, $1.99. All categories now have exactly 15 questions in tranche 2 (positions 21-35).

| # | Category | Product ID | Positions | Price |
|---|---|---|---|---|
| 18 | The High Life | [`wyr_unlock_high_life_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_high_life_2.png) | 21-35 | $1.99 |
| 19 | Moral Compass | [`wyr_unlock_moral_compass_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_moral_compass_2.png) | 21-35 | $1.99 |
| 20 | Social Blunders | [`wyr_unlock_social_blunders_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_social_blunders_2.png) | 21-35 | $1.99 |
| 21 | Time Traveler | [`wyr_unlock_time_traveler_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_time_traveler_2.png) | 21-35 | $1.99 |
| 22 | Career Climber | [`wyr_unlock_career_climber_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_career_climber_2.png) | 21-35 | $1.99 |
| 23 | Tech Dystopia | [`wyr_unlock_tech_dystopia_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_tech_dystopia_2.png) | 21-35 | $1.99 |
| 24 | Wildest Dreams | [`wyr_unlock_wildest_dreams_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_wildest_dreams_2.png) | 21-35 | $1.99 |
| 25 | Tiny Choices | [`wyr_unlock_tiny_choices_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_tiny_choices_2.png) | 21-35 | $1.99 |
| 26 | Make-Believe | [`wyr_unlock_make_believe_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_make_believe_2.png) | 21-35 | $1.99 |
| 27 | Giggle Factory | [`wyr_unlock_giggle_factory_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_giggle_factory_2.png) | 21-35 | $1.99 |
| 28 | Road Trip Rally | [`wyr_unlock_road_trip_rally_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_road_trip_rally_2.png) | 21-35 | $1.99 |
| 29 | Dinner Table | [`wyr_unlock_dinner_table_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_dinner_table_2.png) | 21-35 | $1.99 |
| 30 | Heart to Heart | [`wyr_unlock_heart_to_heart_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_heart_to_heart_2.png) | 21-35 | $1.99 |
| 31 | Future Me | [`wyr_unlock_future_me_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_future_me_2.png) | 21-35 | $1.99 |
| 32 | Real Talk | [`wyr_unlock_real_talk_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_real_talk_2.png) | 21-35 | $1.99 |
| 33 | Holiday Table | [`wyr_unlock_holiday_table_2`](https://github.com/timfong888/would-you-rather/blob/feature/iap-t2-review-screenshots/store/ios/iap-review/wyr_unlock_holiday_table_2.png) | 21-35 | $1.99 |

**Tim's action required before tranche 2 can be sold:** create the 16 NEW products in App Store Connect (dry-run the create workflow first, then `apply=true`). Until then, tranche 2 questions remain locked; the buy button for tranche 2 appears on the paywall but the product does not yet exist in App Store Connect.

**RevenueCat re-sync required before this build ships:** tranche-1 entitlements were renamed from `cat_<id>` to `cat_<id>_1`. Run `npm run rc:sync` to create the new entitlement ids and attach the existing `wyr_unlock_<slug>` products to them. Without this step, every tranche-1 purchase is charged but unlocks nothing on the live build.

## Text changes after creation
The create workflow never changes a product that already exists. Text edits to existing products go through the **Apple IAP text update** workflow (`.github/workflows/apple-iap-update.yml`, `scripts/asc-iap-update.mjs`, #252): dry run by default, writes only with `apply=true` and `confirm=UPDATE-IAP-TEXT`, run only with Tim's go. Under the tranche rule (#238), all tranche-1 descriptions now say "Unlock questions 6-20 of <category>". It changes the en-US name and description only (never price, availability or review state) and skips products that are in review or approved.

## Review screenshot (required per product)
Apple wants a screenshot of the purchase screen for each product, used for review only. They are in `store/ios/iap-review/<productId>.png` (1290x2796, iPhone 6.7"): each category's own paywall at $1.99, and for `wyr_premium_all` the paywall framed on "Or unlock every category · $4.99". They are rendered from the same paywall component in a browser at iPhone size (`scripts/render-iap-review-screenshots.mjs`; no free unlock, approved prices), not captured on an iPhone. If App Review asks for a device capture, replace the files with screenshots from a TestFlight build and re-run the upload with replace=true. Uploaded by the **Apple IAP review screenshots** workflow (`.github/workflows/apple-iap-review-screenshot.yml`): dry run by default, writes only with `apply=true` and `confirm=UPLOAD-IAP-SCREENSHOTS`. Never submits for review.

## Review notes (all products)
`Purchase from the paywall that appears after the free questions in a category. "Or unlock every category" buys the pack. Restore Purchases is on the same screen.`
