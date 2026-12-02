# Icon bundle schema note

**Status: schema unverified against Apple's official docs.**

Apple's Icon Composer `.icon` format is not publicly documented at
`developer.apple.com/documentation/xcode/icon-composer` (404 as of 2026-12-02).
The `icon.json` structure in this bundle is a best-guess based on community
reverse-engineering of Xcode 16 output and WWDC 2024 session materials.

**What needs verification before shipping:**
1. Run Icon Composer on a Mac, import the layers, and compare the generated
   `icon.json` against this file. The top-level keys (`layers`, `files`,
   appearance keys `dark`/`tinted`) may differ.
2. Confirm whether `actool` on Xcode 16 accepts this bundle directly or whether
   it must first be converted to an `.xcassets` asset catalog.
3. Confirm Expo SDK 54 `app.json` accepts a path to a `.icon` directory for
   `ios.icon` (see PR body — SDK 54 likely needs an upgrade or config plugin).

**Fallback:** flat PNGs in `assets/images/` are unchanged and remain the active
icon until the `.icon` path is proven on a TestFlight build.
