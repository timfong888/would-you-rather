/**
 * WCAG-AA contrast helper for per-category CTA tokens.
 * Text: ≥4.5:1   Button fill edge: ≥3:1
 */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function linearize(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const [light, dark] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (light + 0.05) / (dark + 0.05);
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rn ? ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
    : max === gn ? ((bn - rn) / d + 2) / 6
    : ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToHex(h: number, s: number, l: number): string {
  if (s === 0) {
    const v = Math.round(l * 255);
    const hex = Math.min(255, Math.max(0, v)).toString(16).padStart(2, '0');
    return `#${hex}${hex}${hex}`;
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const r = Math.min(255, Math.max(0, Math.round(hue2rgb(p, q, h + 1 / 3) * 255)));
  const g = Math.min(255, Math.max(0, Math.round(hue2rgb(p, q, h) * 255)));
  const b = Math.min(255, Math.max(0, Math.round(hue2rgb(p, q, h - 1 / 3) * 255)));
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

function shiftToMeetRatio(color: string, against: string, minRatio: number, goLighter: boolean): string {
  const [r, g, b] = hexToRgb(color);
  let [h, s, l] = rgbToHsl(r, g, b);
  for (let i = 0; i < 60; i++) {
    if (contrastRatio(hslToHex(h, s, l), against) >= minRatio) return hslToHex(h, s, l);
    l = goLighter ? Math.min(0.95, l + 0.025) : Math.max(0.05, l - 0.025);
  }
  return hslToHex(h, s, l);
}

export const WHITE = '#FFFFFF';
export const DARK_TEXT = '#10131F';

/** Page background colours from constants/theme.ts */
const DARK_BG = '#12121F';
const LIGHT_BG = '#F5E6F0';

/** Surface (card) backgrounds from constants/theme.ts — lighter than pageBg in dark mode,
 *  so the harder target for accentText and border calibration. */
const DARK_SURFACE = '#1E1E32';
/** Light theme card surface (always white). */
const LIGHT_SURFACE = '#FFFFFF';

/** Option A/B brand colours from constants/theme.ts (one per theme). */
const LIGHT_OPTION_A = '#5C54E8';
const LIGHT_OPTION_B = '#E8316A';
const DARK_OPTION_A = '#7A74F0';
const DARK_OPTION_B = '#F05585';

/** Hex opacity suffix for the category-colour chip background (0x20 = 12.5% alpha).
 *  Exported so app/game/[id].tsx and tests share one source of truth. */
export const CHIP_ALPHA_HEX = '20';
/** Chip alpha as a decimal fraction. */
export const CHIP_ALPHA = 0x20 / 255; // 0.12549…

/** Hex opacity suffix for the category-colour hero background (0x10 = 6.25% alpha).
 *  Used by app/complete/[id].tsx and app/categories/[id].tsx hero sections. */
export const HERO_ALPHA_HEX = '10';
/** Hero alpha as a decimal fraction. */
export const HERO_ALPHA = 0x10 / 255; // 0.06275…

/** Hex opacity suffix for the selected option button background (0x15 ≈ 8.2% alpha). */
export const SELECTED_ALPHA_HEX = '15';
/** Selected alpha as a decimal fraction. */
export const SELECTED_ALPHA = 0x15 / 255; // 0.08235…

export interface CtaTokens {
  ctaBg: string;
  ctaText: string;
}

/**
 * Full semantic palette for a game screen, derived from one category colour.
 * See docs/design/palette.md for role definitions and minimum ratios.
 */
export interface CategoryPalette {
  pageBg: string;
  /** Category colour adjusted to ≥4.5:1 vs pageBg. Use for outline-button text, nav links. */
  accentText: string;
  /** Category colour adjusted to ≥4.5:1 vs composited chip bg (catColor@12.5% over pageBg). Use for chip labels. */
  chipText: string;
  /** Category colour adjusted to ≥4.5:1 vs composited hero bg (catColor@6.25% over pageBg). Use for hero/completion titles. */
  heroText: string;
  /** Category colour adjusted to ≥3:1 vs pageBg with text ≥4.5:1 on it. Use for filled CTAs. */
  ctaFill: string;
  /** White or near-black at ≥4.5:1 on ctaFill. Use for text on filled CTAs. */
  onCta: string;
  /** Category colour adjusted to ≥3:1 vs harder of pageBg and surface. Use for outlines, dividers, card borders, progress fill. */
  border: string;
  /** Category colour at ≥4.5:1 vs composited chip bg over card surface. For badges inside cards (feed, QuestionCard). */
  surfaceChipText: string;
  /** Category colour at ≥4.5:1 vs composited hero bg over card surface. For tinted bubbles inside cards. */
  surfaceHeroText: string;
}

/**
 * Alpha-composite a foreground colour at the given opacity over a background colour.
 * Returns the resulting opaque hex colour.
 */
export function compositeColors(fg: string, alpha: number, bg: string): string {
  const [fr, fg_, fb] = hexToRgb(fg);
  const [br, bg_, bb] = hexToRgb(bg);
  const r = Math.round(br * (1 - alpha) + fr * alpha);
  const g = Math.round(bg_ * (1 - alpha) + fg_ * alpha);
  const b = Math.round(bb * (1 - alpha) + fb * alpha);
  return '#' + [r, g, b].map((c) => Math.min(255, Math.max(0, c)).toString(16).padStart(2, '0')).join('');
}

/**
 * Returns a filled-button colour and its text colour that both meet WCAG AA
 * for the given theme:
 * - fill edge vs page background: ≥3:1
 * - text vs fill: ≥4.5:1
 */
export function ctaTokensForTheme(categoryColor: string, isDark: boolean): CtaTokens {
  const pageBg = isDark ? DARK_BG : LIGHT_BG;
  const bgIsLight = relativeLuminance(pageBg) > 0.5;

  // 1. Ensure fill has 3:1 against the harder background.
  //    In dark mode the card surface (#1E1E32) is slightly lighter than pageBg (#12121F),
  //    making it the harder target for a lightened CTA fill. The feed CTA renders on the
  //    card surface, so we must meet 3:1 there. In light mode pageBg is harder than surface.
  const ctaTarget = isDark ? DARK_SURFACE : pageBg;
  let ctaBg = categoryColor;
  if (contrastRatio(ctaBg, ctaTarget) < 3.0) {
    ctaBg = shiftToMeetRatio(ctaBg, ctaTarget, 3.0, !bgIsLight);
  }

  // 2. Pick white vs near-black text; prefer white as it reads better on brand colours
  const whiteRatio = contrastRatio(ctaBg, WHITE);
  const darkRatio = contrastRatio(ctaBg, DARK_TEXT);
  let ctaText = whiteRatio >= darkRatio ? WHITE : DARK_TEXT;

  // 3. If the best text still doesn't meet 4.5:1, shift the bg further
  if (Math.max(whiteRatio, darkRatio) < 4.5) {
    const goLighter = ctaText === DARK_TEXT;
    ctaBg = shiftToMeetRatio(ctaBg, ctaText, 4.5, goLighter);
    // Re-evaluate after shift
    const wr = contrastRatio(ctaBg, WHITE);
    const dr = contrastRatio(ctaBg, DARK_TEXT);
    ctaText = wr >= dr ? WHITE : DARK_TEXT;
  }

  return { ctaBg, ctaText };
}

/**
 * Full semantic palette for all game-screen roles, derived from one category colour.
 * Every returned value is guaranteed to meet its WCAG minimum (see docs/design/palette.md).
 */
export function paletteForCategory(categoryColor: string, isDark: boolean): CategoryPalette {
  const pageBg = isDark ? DARK_BG : LIGHT_BG;
  const bgIsLight = relativeLuminance(pageBg) > 0.5;

  // ctaFill + onCta: reuse existing logic (3:1 fill, 4.5:1 text)
  const { ctaBg: ctaFill, ctaText: onCta } = ctaTokensForTheme(categoryColor, isDark);

  // accentText: ≥4.5:1 vs both pageBg and surface.
  // In dark mode, surface (#1E1E32) is lighter than pageBg (#12121F), so it is the harder target.
  // In light mode, pageBg (#F5E6F0) is harder than pure-white surface (#FFFFFF).
  const accentTarget = isDark ? DARK_SURFACE : pageBg;
  let accentText = categoryColor;
  if (contrastRatio(accentText, accentTarget) < 4.5) {
    accentText = shiftToMeetRatio(accentText, accentTarget, 4.5, !bgIsLight);
  }

  // border: ≥3:1 vs harder of pageBg and surface (option cards, result banner, match card all use surface).
  // In dark mode surface (#1E1E32) is lighter than pageBg, making it the harder target.
  // In light mode pageBg (#F5E6F0) is harder than pure-white surface (#FFFFFF).
  const borderTarget = isDark ? DARK_SURFACE : pageBg;
  let border = categoryColor;
  if (contrastRatio(border, borderTarget) < 3.0) {
    border = shiftToMeetRatio(border, borderTarget, 3.0, !bgIsLight);
  }

  // chipText: category colour at ≥4.5:1 vs composited chip background
  // The chip uses backgroundColor: `${catColor}${CHIP_ALPHA_HEX}` = catColor @ 12.5% alpha over pageBg
  const chipBg = compositeColors(categoryColor, CHIP_ALPHA, pageBg);
  const chipBgIsLight = relativeLuminance(chipBg) > 0.5;
  let chipText = categoryColor;
  if (contrastRatio(chipText, chipBg) < 4.5) {
    chipText = shiftToMeetRatio(chipText, chipBg, 4.5, !chipBgIsLight);
  }

  // heroText: category colour at ≥4.5:1 vs composited hero background
  // Hero sections use backgroundColor: `${catColor}${HERO_ALPHA_HEX}` = catColor @ 6.25% alpha over pageBg
  const heroBg = compositeColors(categoryColor, HERO_ALPHA, pageBg);
  const heroBgIsLight = relativeLuminance(heroBg) > 0.5;
  let heroText = categoryColor;
  if (contrastRatio(heroText, heroBg) < 4.5) {
    heroText = shiftToMeetRatio(heroText, heroBg, 4.5, !heroBgIsLight);
  }

  // surfaceChipText: same as chipText but composited over card surface instead of pageBg
  const surface = isDark ? DARK_SURFACE : LIGHT_SURFACE;
  const surfaceChipBg = compositeColors(categoryColor, CHIP_ALPHA, surface);
  const surfaceChipBgIsLight = relativeLuminance(surfaceChipBg) > 0.5;
  let surfaceChipText = categoryColor;
  if (contrastRatio(surfaceChipText, surfaceChipBg) < 4.5) {
    surfaceChipText = shiftToMeetRatio(surfaceChipText, surfaceChipBg, 4.5, !surfaceChipBgIsLight);
  }

  // surfaceHeroText: same as heroText but composited over card surface
  const surfaceHeroBg = compositeColors(categoryColor, HERO_ALPHA, surface);
  const surfaceHeroBgIsLight = relativeLuminance(surfaceHeroBg) > 0.5;
  let surfaceHeroText = categoryColor;
  if (contrastRatio(surfaceHeroText, surfaceHeroBg) < 4.5) {
    surfaceHeroText = shiftToMeetRatio(surfaceHeroText, surfaceHeroBg, 4.5, !surfaceHeroBgIsLight);
  }

  return { pageBg, accentText, chipText, heroText, ctaFill, onCta, border, surfaceChipText, surfaceHeroText };
}

/**
 * Returns the most-readable AA-safe text colour for a given opaque background.
 * Prefers white, then DARK_TEXT, then pure black (needed for medium-luminance fills
 * such as the option-B colour in the light theme where neither white nor DARK_TEXT
 * alone reaches 4.5:1).
 */
export function accessibleTextOn(bg: string): string {
  if (contrastRatio(bg, WHITE) >= 4.5) return WHITE;
  if (contrastRatio(bg, DARK_TEXT) >= 4.5) return DARK_TEXT;
  return '#000000';
}

/**
 * Semantic roles for the fixed option-A (purple) and option-B (pink) colours.
 * Unlike CategoryPalette, these are theme-scoped (not per-category).
 */
export interface OptionPalette {
  /** ≥4.5:1 on card surface (#FFF / #1E1E32). Use for vote percentages, choice text, pill text. */
  textA: string;
  textB: string;
  /** ≥4.5:1 on composited selected bg (solidFill@SELECTED_ALPHA over surface). For selected option text. */
  selectedTextA: string;
  selectedTextB: string;
  /** ≥4.5:1 on composited badge bg (solidFill@12.5% over surface). Use for unselected badge letter. */
  badgeLabelA: string;
  badgeLabelB: string;
  /** ≥3:1 on card surface. Use for outlines, left-accent bars, pill borders. */
  borderA: string;
  borderB: string;
  /** Solid fill colour for selected/active badges. White text ≥4.5:1 on it. */
  solidFillA: string;
  solidFillB: string;
  /** White or near-dark at ≥4.5:1 on solidFill. Use for text on solid badges. */
  onFillA: string;
  onFillB: string;
}

/**
 * Computes WCAG-compliant option palette roles for the current theme.
 * All roles are calibrated against the card surface (harder of the two backgrounds).
 */
export function optionPaletteForTheme(isDark: boolean): OptionPalette {
  const surface = isDark ? DARK_SURFACE : LIGHT_SURFACE;
  const optA = isDark ? DARK_OPTION_A : LIGHT_OPTION_A;
  const optB = isDark ? DARK_OPTION_B : LIGHT_OPTION_B;
  // On a light surface we need to darken; on a dark surface we need to lighten.
  const goLighter = isDark;

  // Composite base for badge and selected-text calibration.
  // In light mode pageBg (#F5E6F0) is slightly less luminant than the white surface, making
  // it the harder target for a dark label on a tinted chip. In dark mode the card surface
  // (#1E1E32) is slightly lighter than pageBg, so it remains the harder target.
  // Both the game-screen OptionButton (over pageBg) and the feed option row (over pageBg)
  // need to meet 4.5:1 on the resulting composite colour.
  const compositeBase = isDark ? surface : LIGHT_BG;

  // text: ≥4.5:1 on card surface
  const textA = contrastRatio(optA, surface) >= 4.5 ? optA : shiftToMeetRatio(optA, surface, 4.5, goLighter);
  const textB = contrastRatio(optB, surface) >= 4.5 ? optB : shiftToMeetRatio(optB, surface, 4.5, goLighter);

  // border: ≥3:1 on card surface
  const borderA = contrastRatio(optA, surface) >= 3.0 ? optA : shiftToMeetRatio(optA, surface, 3.0, goLighter);
  const borderB = contrastRatio(optB, surface) >= 3.0 ? optB : shiftToMeetRatio(optB, surface, 3.0, goLighter);

  // solidFill: darken until white text ≥4.5:1 on it (computed before badgeLabel because the
  // unselected badge uses solidFill@CHIP_ALPHA, not raw optColor@CHIP_ALPHA)
  let solidFillA = optA;
  if (contrastRatio(WHITE, solidFillA) < 4.5) solidFillA = shiftToMeetRatio(solidFillA, WHITE, 4.5, false);
  let solidFillB = optB;
  if (contrastRatio(WHITE, solidFillB) < 4.5) solidFillB = shiftToMeetRatio(solidFillB, WHITE, 4.5, false);

  // badgeLabel: ≥4.5:1 on composited badge bg (solidFill@CHIP_ALPHA over compositeBase).
  // Both OptionButton (game screen, pageBg parent) and feed option rows (pageBg) need to pass.
  const badgeBgA = compositeColors(solidFillA, CHIP_ALPHA, compositeBase);
  const badgeBgAIsLight = relativeLuminance(badgeBgA) > 0.5;
  const badgeLabelA = contrastRatio(optA, badgeBgA) >= 4.5 ? optA : shiftToMeetRatio(optA, badgeBgA, 4.5, !badgeBgAIsLight);

  const badgeBgB = compositeColors(solidFillB, CHIP_ALPHA, compositeBase);
  const badgeBgBIsLight = relativeLuminance(badgeBgB) > 0.5;
  const badgeLabelB = contrastRatio(optB, badgeBgB) >= 4.5 ? optB : shiftToMeetRatio(optB, badgeBgB, 4.5, !badgeBgBIsLight);

  // selectedText: ≥4.5:1 on composited selected bg (solidFill at SELECTED_ALPHA over compositeBase).
  const selBgA = compositeColors(solidFillA, SELECTED_ALPHA, compositeBase);
  const selBgAIsLight = relativeLuminance(selBgA) > 0.5;
  const selectedTextA = contrastRatio(optA, selBgA) >= 4.5 ? optA : shiftToMeetRatio(optA, selBgA, 4.5, !selBgAIsLight);

  const selBgB = compositeColors(solidFillB, SELECTED_ALPHA, compositeBase);
  const selBgBIsLight = relativeLuminance(selBgB) > 0.5;
  const selectedTextB = contrastRatio(optB, selBgB) >= 4.5 ? optB : shiftToMeetRatio(optB, selBgB, 4.5, !selBgBIsLight);

  // onFill: white if it passes, else dark text
  const onFillA = contrastRatio(WHITE, solidFillA) >= 4.5 ? WHITE : DARK_TEXT;
  const onFillB = contrastRatio(WHITE, solidFillB) >= 4.5 ? WHITE : DARK_TEXT;

  return { textA, textB, selectedTextA, selectedTextB, badgeLabelA, badgeLabelB, borderA, borderB, solidFillA, solidFillB, onFillA, onFillB };
}
