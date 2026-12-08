/**
 * Generates a CTA contrast contact sheet HTML file showing all 18 categories
 * in dark + light theme with their computed ctaBg / ctaText tokens.
 * Run: node scripts/generate-cta-contact-sheet.mjs > /tmp/cta-contact-sheet.html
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

function card(cat, isDark) {
  const pageBg = isDark ? '#12121F' : '#F5E6F0';
  const pageText = isDark ? '#F0F0FF' : '#1A1A2E';
  const pageTextSec = isDark ? '#B0B0CC' : '#5A5A7A';
  const { ctaBg, ctaText } = ctaTokensForTheme(cat.color, isDark);
  const fillRatio = contrastRatio(ctaBg, pageBg).toFixed(1);
  const textRatio = contrastRatio(ctaBg, ctaText).toFixed(1);
  const chipBg = cat.color + '20';
  return `
  <div style="background:${pageBg};border-radius:12px;padding:12px;min-width:200px;">
    <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px;">
      <div style="background:${chipBg};border-radius:999px;padding:3px 8px;display:flex;align-items:center;gap:4px;">
        <span style="font-size:13px;">${cat.emoji}</span>
        <span style="color:${ctaBg};font-size:10px;font-weight:800;letter-spacing:1px;">${cat.label.toUpperCase()}</span>
      </div>
    </div>
    <div style="color:${pageTextSec};font-size:11px;margin-bottom:8px;">WOULD YOU RATHER...</div>
    <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px;">
      <div style="border:1.5px solid ${cat.color}40;border-radius:8px;padding:6px 10px;color:${pageText};font-size:11px;">Option A</div>
      <div style="border:1.5px solid ${cat.color}40;border-radius:8px;padding:6px 10px;color:${pageText};font-size:11px;">Option B</div>
    </div>
    <div style="background:${ctaBg};border-radius:999px;padding:10px 14px;text-align:center;margin-bottom:4px;">
      <span style="color:${ctaText};font-size:12px;font-weight:600;">🔗  Send this question to a friend</span>
    </div>
    <div style="border:1.5px solid ${cat.color};border-radius:999px;padding:7px 14px;text-align:center;background:transparent;">
      <span style="color:${cat.color};font-size:11px;font-weight:800;letter-spacing:1px;">NEXT QUESTION →</span>
    </div>
    <div style="color:${pageTextSec};font-size:9px;margin-top:6px;text-align:center;">
      fill ${fillRatio}:1 · text ${textRatio}:1 · ${isDark ? 'dark' : 'light'}
    </div>
  </div>`;
}

const rows = CATEGORIES.map(cat => `
  <div style="display:contents;">
    ${card(cat, true)}
    ${card(cat, false)}
  </div>
`).join('');

const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<title>CTA Contrast Contact Sheet</title>
<style>
  body { margin: 0; padding: 20px; background: #0a0a14; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
  h1 { color: #fff; font-size: 18px; margin-bottom: 6px; }
  p { color: #888; font-size: 12px; margin-bottom: 20px; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; max-width: 500px; }
  .header { color: #888; font-size: 11px; text-align:center; padding: 4px; }
</style>
</head>
<body>
<h1>Would You Rather — CTA Contrast Contact Sheet</h1>
<p>18 categories · dark (left) + light (right) · WCAG AA: text ≥4.5:1, fill ≥3:1</p>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;max-width:500px;margin-bottom:4px;">
  <div class="header">◼ Dark theme</div>
  <div class="header">◻ Light theme</div>
</div>
<div class="grid">
${rows}
</div>
</body>
</html>`;

const outPath = '/tmp/cta-contact-sheet.html';
writeFileSync(outPath, html);
console.log(`Written to ${outPath}`);
