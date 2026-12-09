/**
 * Generates a full palette contact sheet HTML showing all 18 categories
 * in dark + light theme with the complete paletteForCategory role set and
 * a rendered question screen (category chip, options, heart divider, CTAs,
 * recipient actions: play-another + send-back, result banner, match card).
 * Run: node scripts/generate-cta-contact-sheet.mjs
 * Output: /tmp/cta-contact-sheet.html  (also /tmp/cta-contact-sheet-*.png when
 *   called from scripts/render-contact-sheet.mjs via Playwright)
 */
import { writeFileSync } from 'node:fs';

// Inline the contrast functions to avoid tsx/import complexity
function hexToRgb(hex) {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function linearize(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}
function contrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const [light, dark] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (light + 0.05) / (dark + 0.05);
}
function rgbToHsl(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rn ? ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
      : max === gn ? ((bn - rn) / d + 2) / 6
      : ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}
function hue2rgb(p, q, t) {
  if (t < 0) t += 1; if (t > 1) t -= 1;
  if (t < 1/6) return p + (q - p) * 6 * t;
  if (t < 1/2) return q;
  if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
  return p;
}
function hslToHex(h, s, l) {
  if (s === 0) { const v = Math.round(l*255).toString(16).padStart(2,'0'); return `#${v}${v}${v}`; }
  const q = l < 0.5 ? l*(1+s) : l+s-l*s, p = 2*l-q;
  const r = Math.min(255, Math.max(0, Math.round(hue2rgb(p,q,h+1/3)*255)));
  const g = Math.min(255, Math.max(0, Math.round(hue2rgb(p,q,h)*255)));
  const b = Math.min(255, Math.max(0, Math.round(hue2rgb(p,q,h-1/3)*255)));
  return '#'+[r,g,b].map(c=>c.toString(16).padStart(2,'0')).join('');
}
function shiftToMeetRatio(color, against, minRatio, goLighter) {
  const [r,g,b] = hexToRgb(color);
  let [h,s,l] = rgbToHsl(r,g,b);
  for (let i = 0; i < 60; i++) {
    if (contrastRatio(hslToHex(h,s,l), against) >= minRatio) return hslToHex(h,s,l);
    l = goLighter ? Math.min(0.95, l+0.025) : Math.max(0.05, l-0.025);
  }
  return hslToHex(h,s,l);
}
const WHITE = '#FFFFFF', DARK_TEXT = '#10131F';
function ctaTokensForTheme(categoryColor, isDark) {
  const pageBg = isDark ? '#12121F' : '#F5E6F0';
  const bgIsLight = relativeLuminance(pageBg) > 0.5;
  let ctaBg = categoryColor;
  if (contrastRatio(ctaBg, pageBg) < 3.0) ctaBg = shiftToMeetRatio(ctaBg, pageBg, 3.0, !bgIsLight);
  const wr = contrastRatio(ctaBg, WHITE), dr = contrastRatio(ctaBg, DARK_TEXT);
  let ctaText = wr >= dr ? WHITE : DARK_TEXT;
  if (Math.max(wr, dr) < 4.5) {
    ctaBg = shiftToMeetRatio(ctaBg, ctaText, 4.5, ctaText === DARK_TEXT);
    const wr2 = contrastRatio(ctaBg, WHITE), dr2 = contrastRatio(ctaBg, DARK_TEXT);
    ctaText = wr2 >= dr2 ? WHITE : DARK_TEXT;
  }
  return { ctaBg, ctaText };
}

function compositeColors(fg, alpha, bg) {
  const [fr,fg_,fb] = hexToRgb(fg), [br,bg_,bb] = hexToRgb(bg);
  const r = Math.round(br*(1-alpha)+fr*alpha), g = Math.round(bg_*(1-alpha)+fg_*alpha), b = Math.round(bb*(1-alpha)+fb*alpha);
  return '#'+[r,g,b].map(c=>Math.min(255,Math.max(0,c)).toString(16).padStart(2,'0')).join('');
}

const CHIP_ALPHA = 0x20 / 255; // 12.5% — matches lib/ctaContrast.ts CHIP_ALPHA export

function paletteForCategory(categoryColor, isDark) {
  const pageBg = isDark ? '#12121F' : '#F5E6F0';
  const surface = isDark ? '#1E1E32' : '#FFFFFF';
  const bgIsLight = relativeLuminance(pageBg) > 0.5;
  const { ctaBg: ctaFill, ctaText: onCta } = ctaTokensForTheme(categoryColor, isDark);
  const accentTarget = isDark ? surface : pageBg;
  let accentText = categoryColor;
  if (contrastRatio(accentText, accentTarget) < 4.5) accentText = shiftToMeetRatio(accentText, accentTarget, 4.5, !bgIsLight);
  const borderTarget = isDark ? surface : pageBg;
  let border = categoryColor;
  if (contrastRatio(border, borderTarget) < 3.0) border = shiftToMeetRatio(border, borderTarget, 3.0, !bgIsLight);
  const chipBg = compositeColors(categoryColor, CHIP_ALPHA, pageBg);
  const chipBgIsLight = relativeLuminance(chipBg) > 0.5;
  let chipText = categoryColor;
  if (contrastRatio(chipText, chipBg) < 4.5) chipText = shiftToMeetRatio(chipText, chipBg, 4.5, !chipBgIsLight);
  return { pageBg, accentText, chipText, ctaFill, onCta, border };
}

const CATEGORIES = [
  { id: 'high-life',       label: 'The High Life',   emoji: '👑', color: '#C9A84C' },
  { id: 'moral-compass',   label: 'Moral Compass',   emoji: '🧭', color: '#2D6A4F' },
  { id: 'midnight-secrets',label: 'Midnight Secrets',emoji: '🌙', color: '#7B2FBE' },
  { id: 'social-blunders', label: 'Social Blunders', emoji: '🙈', color: '#1B4FA8' },
  { id: 'time-traveler',   label: 'Time Traveler',   emoji: '⏳', color: '#C0392B' },
  { id: 'deep-desires',    label: 'Deep Desires',    emoji: '💎', color: '#8B2252' },
  { id: 'career-climber',  label: 'Career Climber',  emoji: '💼', color: '#1A7F64' },
  { id: 'tech-dystopia',   label: 'Tech Dystopia',   emoji: '🤖', color: '#2C4A6E' },
  { id: 'wildest-dreams',  label: 'Wildest Dreams',  emoji: '🌈', color: '#4B1C8C' },
  { id: 'tiny-choices',    label: 'Tiny Choices',    emoji: '🌟', color: '#D9822B' },
  { id: 'make-believe',    label: 'Make-Believe',    emoji: '🧚', color: '#7A5BD6' },
  { id: 'giggle-factory',  label: 'Giggle Factory',  emoji: '😂', color: '#E0559B' },
  { id: 'road-trip-rally', label: 'Road Trip Rally', emoji: '🚗', color: '#2E86C1' },
  { id: 'dinner-table',    label: 'Dinner Table',    emoji: '🍽️', color: '#3F9B6B' },
  { id: 'heart-to-heart',  label: 'Heart to Heart',  emoji: '❤️', color: '#D9486C' },
  { id: 'future-me',       label: 'Future Me',       emoji: '🔮', color: '#14908F' },
  { id: 'real-talk',       label: 'Real Talk',       emoji: '💬', color: '#34495E' },
  { id: 'holiday-table',   label: 'Holiday Table',   emoji: '🎄', color: '#B5333E' },
];

/** Full question screen card: chip, progress, options, heart, CTAs, recipient actions, result banner, match card */
function questionCard(cat, isDark) {
  const pal = paletteForCategory(cat.color, isDark);
  const pageText = isDark ? '#F0F0FF' : '#1A1A2E';
  const pageTextSec = isDark ? '#B0B0CC' : '#5A5A7A';
  const surface = isDark ? '#1E1E32' : '#FFFFFF';
  const optionA = isDark ? '#7A74F0' : '#5C54E8';   // brand purple
  const optionB = isDark ? '#F05585' : '#E8316A';   // brand pink

  const chipBgForDisplay = compositeColors(cat.color, CHIP_ALPHA, pal.pageBg);
  const ratios = [
    `accentText ${contrastRatio(pal.accentText, pal.pageBg).toFixed(1)}:1`,
    `chipText ${contrastRatio(pal.chipText, chipBgForDisplay).toFixed(1)}:1`,
    `ctaFill ${contrastRatio(pal.ctaFill, pal.pageBg).toFixed(1)}:1`,
    `onCta ${contrastRatio(pal.onCta, pal.ctaFill).toFixed(1)}:1`,
    `border ${contrastRatio(pal.border, pal.pageBg).toFixed(1)}:1`,
  ].join(' · ');

  return `
  <div style="background:${pal.pageBg};border-radius:12px;padding:12px;width:220px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;box-sizing:border-box;">
    <!-- nav + chip + progress -->
    <div style="color:${pageTextSec};font-size:9px;margin-bottom:6px;">← All Categories</div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
      <div style="background:${cat.color}20;border-radius:999px;padding:3px 8px;display:flex;align-items:center;gap:4px;">
        <span style="font-size:11px;">${cat.emoji}</span>
        <span style="color:${pal.chipText};font-size:9px;font-weight:800;letter-spacing:1px;">${cat.label.toUpperCase()}</span>
      </div>
      <span style="color:${pageTextSec};font-size:9px;font-weight:700;letter-spacing:1px;">Q 8 OF 35</span>
    </div>
    <!-- progress bar -->
    <div style="height:3px;background:${isDark?'#2A2A45':'#EDD5E8'};border-radius:999px;margin-bottom:8px;">
      <div style="height:100%;width:23%;background:${pal.border};border-radius:999px;"></div>
    </div>
    <!-- wyr label -->
    <div style="color:${pageTextSec};font-size:10px;font-style:italic;text-align:center;margin-bottom:8px;">WOULD YOU RATHER...</div>
    <!-- option A -->
    <div style="border:2px solid ${pal.border};border-radius:8px;padding:6px 8px;background:${surface};margin-bottom:4px;display:flex;align-items:center;gap:6px;">
      <div style="width:22px;height:22px;border-radius:999px;border:1.5px solid ${optionA};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
        <span style="color:${optionA};font-size:10px;font-weight:800;">A</span>
      </div>
      <span style="color:${pageText};font-size:10px;">Live in a penthouse…</span>
    </div>
    <!-- heart divider -->
    <div style="display:flex;align-items:center;gap:6px;margin:4px 0;">
      <div style="flex:1;height:1px;background:${pal.border};opacity:0.5;"></div>
      <div style="width:28px;height:28px;border-radius:999px;border:1.5px solid ${pal.border};background:${cat.color}15;display:flex;align-items:center;justify-content:center;">
        <span style="color:${pal.border};font-size:12px;">♥</span>
      </div>
      <div style="flex:1;height:1px;background:${pal.border};opacity:0.5;"></div>
    </div>
    <!-- option B (selected) -->
    <div style="border:2px solid ${optionB};border-radius:8px;padding:6px 8px;background:${optionB}15;margin-bottom:8px;display:flex;align-items:center;gap:6px;position:relative;overflow:hidden;">
      <div style="position:absolute;left:0;top:0;bottom:0;width:3px;background:${optionB};border-radius:8px 0 0 8px;"></div>
      <div style="width:22px;height:22px;border-radius:999px;background:${optionB};display:flex;align-items:center;justify-content:center;flex-shrink:0;margin-left:4px;">
        <span style="color:#fff;font-size:10px;font-weight:800;">B</span>
      </div>
      <span style="color:${optionB};font-size:10px;">Travel forever…</span>
    </div>
    <!-- result banner -->
    <div style="background:${surface};border:1px solid ${pal.border};border-radius:8px;padding:8px;display:flex;align-items:center;gap:8px;margin-bottom:6px;">
      <span style="font-size:18px;">🎯</span>
      <div>
        <div style="color:${pageText};font-size:10px;font-weight:800;">With the majority!</div>
        <div style="color:${pageTextSec};font-size:9px;">62% of 1,204 players chose Option B</div>
      </div>
    </div>
    <!-- match card -->
    <div style="background:${surface};border:1.5px solid ${pal.border};border-radius:8px;padding:8px;margin-bottom:6px;">
      <div style="color:${pageText};font-size:10px;font-weight:700;margin-bottom:3px;">🎉 You both matched!</div>
      <div style="color:${pageTextSec};font-size:9px;">Same vibe, different reasons</div>
    </div>
    <!-- recipient actions: play another + send back -->
    <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:6px;">
      <div style="background:${pal.ctaFill};border-radius:999px;padding:7px 10px;text-align:center;">
        <span style="color:${pal.onCta};font-size:10px;font-weight:800;letter-spacing:1px;">PLAY ANOTHER</span>
      </div>
      <div style="border:1.5px solid ${pal.border};border-radius:999px;padding:6px 10px;text-align:center;background:${surface};">
        <span style="color:${pal.accentText};font-size:10px;font-weight:700;">Send one back</span>
      </div>
    </div>
    <!-- share CTA + next -->
    <div style="background:${pal.ctaFill};border-radius:999px;padding:7px 10px;text-align:center;margin-bottom:4px;">
      <span style="color:${pal.onCta};font-size:10px;font-weight:700;">🔗  Send this question to a friend</span>
    </div>
    <div style="border:1.5px solid ${pal.border};border-radius:999px;padding:5px 10px;text-align:center;">
      <span style="color:${pal.accentText};font-size:10px;font-weight:800;letter-spacing:1px;">NEXT QUESTION →</span>
    </div>
    <!-- ratios -->
    <div style="color:${pageTextSec};font-size:8px;margin-top:6px;text-align:center;">${ratios}</div>
    <div style="color:${pageTextSec};font-size:8px;text-align:center;">${isDark ? '◼ dark' : '◻ light'}</div>
  </div>`;
}

const rows = CATEGORIES.map(cat => `
  <div style="display:contents;">
    ${questionCard(cat, true)}
    ${questionCard(cat, false)}
  </div>
`).join('');

const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>Would You Rather — Palette Contact Sheet</title>
<style>
  body { margin: 0; padding: 24px; background: #0a0a14; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  h1 { color: #fff; font-size: 18px; margin-bottom: 4px; }
  p { color: #888; font-size: 12px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: repeat(2, 230px); gap: 16px; }
  .header { color: #888; font-size: 11px; text-align: center; padding: 4px; }
  .cat-label { color: #aaa; font-size: 10px; padding: 4px 0 2px; }
</style>
</head>
<body>
<h1>Would You Rather — Palette Contact Sheet (issue #519)</h1>
<p>18 categories × dark + light · Full question screen · WCAG AA: accentText ≥4.5:1, ctaFill ≥3:1, onCta ≥4.5:1, border ≥3:1</p>
<div style="display:grid;grid-template-columns:230px 230px;gap:4px;margin-bottom:4px;">
  <div class="header">◼ Dark theme</div>
  <div class="header">◻ Light theme</div>
</div>
${CATEGORIES.map(cat => `
<div>
  <div class="cat-label">${cat.emoji} ${cat.label} (${cat.color})</div>
  <div class="grid">${questionCard(cat, true)}${questionCard(cat, false)}</div>
</div>`).join('\n')}
</body>
</html>`;

const outPath = '/tmp/cta-contact-sheet.html';
writeFileSync(outPath, html);
console.log(`Written to ${outPath}`);
