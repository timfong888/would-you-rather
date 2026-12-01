/**
 * Verifies App Store screenshot captions comply with Apple's asset rules (2026).
 *
 * Apple prohibits: specific pricing, discounts, website URLs, copyright marks,
 * awards, and other-platform logos in listing assets. Assets must meet a 4+
 * age rating even when the app itself is rated higher.
 *
 * This test fails if any caption line in storyboard.json contains:
 * - Currency symbols ($, €, £, ¥, ₹, etc.)
 * - Percent signs (%)
 * - URLs (http, www, .com, .fyi, .app, .io)
 * - Copyright or trademark marks (©, ®, ™, (c), (R), (TM))
 * - Discount / pricing words (free, off, save, deal, sale, discount, promo, coupon)
 * - Competing platform names (Android, Google Play, Windows, Amazon, Facebook,
 *   Instagram, TikTok, Twitter, Snapchat)
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('.');
const storyboard = JSON.parse(
  readFileSync(path.join(ROOT, 'store/ios/storyboard.json'), 'utf8'),
);

const FORBIDDEN: Array<{ label: string; pattern: RegExp }> = [
  // Pricing / currency
  { label: 'currency symbol ($, €, £, ¥, etc.)', pattern: /[$€£¥₹₩₪₽¢]/ },
  { label: 'percent sign (%)', pattern: /%/ },
  // URLs
  { label: 'URL — http(s)://', pattern: /https?:\/\//i },
  { label: 'URL — www.', pattern: /\bwww\./i },
  { label: 'URL — .com', pattern: /\.com\b/i },
  { label: 'URL — .fyi', pattern: /\.fyi\b/i },
  { label: 'URL — .app', pattern: /\.app\b/i },
  { label: 'URL — .io', pattern: /\.io\b/i },
  // Copyright / trademark marks
  { label: 'copyright mark ©', pattern: /©/ },
  { label: 'registered mark ®', pattern: /®/ },
  { label: 'trademark mark ™', pattern: /™/ },
  { label: 'copyright notation (c)', pattern: /\(c\)/i },
  { label: 'copyright notation (R)', pattern: /\(r\)/i },
  { label: 'trademark notation (TM)', pattern: /\(tm\)/i },
  // Discount / pricing words
  { label: 'discount word "free"', pattern: /\bfree\b/i },
  { label: 'discount word "off"', pattern: /\boff\b/i },
  { label: 'discount word "save"', pattern: /\bsave\b/i },
  { label: 'discount word "deal"', pattern: /\bdeal\b/i },
  { label: 'discount word "sale"', pattern: /\bsale\b/i },
  { label: 'discount word "discount"', pattern: /\bdiscount\b/i },
  { label: 'discount word "promo"', pattern: /\bpromo\b/i },
  { label: 'discount word "coupon"', pattern: /\bcoupon\b/i },
  // Competing platform names
  { label: 'platform name "Android"', pattern: /\bandroid\b/i },
  { label: 'platform name "Google Play"', pattern: /google play/i },
  { label: 'platform name "Windows"', pattern: /\bwindows\b/i },
  { label: 'platform name "Amazon"', pattern: /\bamazon\b/i },
  { label: 'platform name "Facebook"', pattern: /\bfacebook\b/i },
  { label: 'platform name "Instagram"', pattern: /\binstagram\b/i },
  { label: 'platform name "TikTok"', pattern: /\btiktok\b/i },
  { label: 'platform name "Twitter"', pattern: /\btwitter\b/i },
  { label: 'platform name "Snapchat"', pattern: /\bsnapchat\b/i },
];

describe('App Store caption compliance (Apple asset rules)', () => {
  for (const shot of storyboard.shots as Array<{ id: string; lines: string[] }>) {
    test(`shot ${shot.id}: captions pass Apple asset rules`, () => {
      for (const line of shot.lines) {
        for (const { label, pattern } of FORBIDDEN) {
          assert.ok(
            !pattern.test(line),
            `shot ${shot.id} caption "${line}" contains ${label}`,
          );
        }
      }
    });
  }
});
