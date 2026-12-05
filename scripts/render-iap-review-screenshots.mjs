#!/usr/bin/env node
/**
 * Renders the App Review screenshot for each in-app purchase in
 * store/ios/iap-products.json: the paywall that sells it, at iPhone 6.7"
 * size (1290x2796), into store/ios/iap-review/<productId>.png.
 *
 * Build first, without any free unlock and with a placeholder sandbox key so
 * the paywall shows its real purchase buttons and the approved prices:
 *   EXPO_PUBLIC_DEPLOY_ENV=development EXPO_PUBLIC_RC_WEB_KEY=rcb_sb_screenshot npm run build:web
 *   git checkout -- public/
 *   node scripts/render-iap-review-screenshots.mjs
 * With no stored RevenueCat user the web SDK is never configured, so nothing
 * goes over the network and the paywall shows the approved $1.99 / $4.99.
 *
 * The 9 kids and teen paywalls sit behind the grown-ups gate and require SELLABLE_YOUNG_TRANCHES = true
 * (constants/questions.ts) to show an active buy button. To shoot them, pass --young-sellable: the script
 * adds a temporary git worktree of HEAD, patches the constant to true there, links node_modules, builds there and
 * renders from that dist, then removes the worktree (also on error, Ctrl-C, SIGTERM and SIGHUP). Your working
 * tree is never modified, so nothing needs restoring, and the patch is never committed. The gate is answered by
 * reading its sum from the screen and typing it, as a person would; no gate code is touched.
 *   node scripts/render-iap-review-screenshots.mjs --young-sellable
 * Without the flag it renders the 8 grown-up products from the existing dist/ and skips the 9 kids and teen
 * shots with "needs --young-sellable" (exit 0 when only those are skipped).
 *
 * Each shot is checked before it is written: it must show the product's price
 * and name, and never "FREE FOR NOW" or "TEST MODE".
 */
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
// playwright is loaded in main(), so importing the pure helpers (shotPlan, FORBIDDEN) in unit tests needs no browser package.

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let DIST = '';
const OUT = path.join(ROOT, 'store/ios/iap-review');
const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'store/ios/iap-products.json'), 'utf8'));

/** Which paywall sells each product, and the text the shot must show. */
export const YOUNG_PRODUCTS = /^wyr_unlock_(tiny_choices|make_believe|giggle_factory|road_trip_rally|dinner_table|heart_to_heart|future_me|real_talk|holiday_table)$/;

/** Tranche-2 product id pattern. */
const TRANCHE2_PRODUCT = /^wyr_unlock_.+_2$/;

export function shotPlan(products, { youngSellable = false, t2Sellable = false } = {}) {
  return products.map((p) => {
    if (p.productId === 'wyr_premium_all') {
      // The pack is sold on every category paywall ("Or unlock every category").
      return { ...p, route: '/unlock/high-life', mustShow: [`$${p.priceUsd}`, 'unlock every category'], renderable: youngSellable || !YOUNG_PRODUCTS.test(p.productId) };
    }
    // Tranche-2 products: render from the base-category paywall in the t2 state.
    // The script simulates tranche-1 ownership (localStorage injection) and builds a patched
    // dist (--t2-sellable worktree) that shows k=2 as purchasable. Without the flag these are
    // skipped and the caller must generate them via a device screenshot instead.
    if (TRANCHE2_PRODUCT.test(p.productId)) {
      const baseSlug = p.productId.replace(/^wyr_unlock_/, '').replace(/_2$/, '').replace(/_/g, '-');
      // 'page:21.' checks the full page text (not the visible frame) — teaser questions start below the fold.
      return { ...p, isTranche2: true, route: `/unlock/${baseSlug}`, mustShow: [`$${p.priceUsd}`, 'page:21.'], renderable: t2Sellable };
    }
    const category = p.productId.replace(/^wyr_unlock_/, '').replace(/_/g, '-');
    return { ...p, route: `/unlock/${category}`, mustShow: [`$${p.priceUsd}`, p.displayName], renderable: youngSellable || !YOUNG_PRODUCTS.test(p.productId) };
  });
}

export const FORBIDDEN = ['FREE FOR NOW', 'TEST MODE'];

const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const rewrites = (vercel.rewrites || []).map((r) => ({
  re: new RegExp('^' + r.source.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'),
  dest: r.destination,
}));
const resolve = (u) => {
  for (const { re, dest } of rewrites) {
    const m = u.match(re);
    if (m) return dest.replace(/:(\w+)/g, (_, k) => m.groups[k]);
  }
  return u;
};
// Only files inside DIST are served (after resolving `..` and symlinks).
const inDist = (f) => {
  try {
    const real = fs.realpathSync(f);
    return (real === DIST || real.startsWith(DIST + path.sep)) && fs.statSync(real).isFile() ? real : null;
  } catch {
    return null;
  }
};

/**
 * Build the web app in a temporary git worktree of HEAD with four patches applied:
 *  1. contexts/UnlockedContext.tsx: (a) remove the !FREE_UNLOCK guard so localStorage is
 *     always readable; (b) set FREE_UNLOCK = true so openTranchesFor receives
 *     testUnlockEnabled: true and grantSets() includes the injected entitlements.
 *     Without (b), testUnlocks is never consulted and nextTranche.k stays 1, so the
 *     script captures the tranche-1 paywall again instead of tranche-2.
 *  2. app/unlock/[id].tsx: sellable condition extended from k===1 to k<=2 so the tranche-2
 *     buy button is active.
 *  3. constants/questions.ts: SELLABLE_YOUNG_TRANCHES = true so the 9 young-category
 *     tranche-2 paywalls show an active buy button (not "MORE AVAILABLE SOON").
 * Returns { dist, cleanup }. The caller's working tree is not touched.
 * The render loop injects localStorage with the tranche-1 entitlement id via addInitScript.
 * This build also works for the combined --young-sellable --t2-sellable case: with
 * SELLABLE_YOUNG_TRANCHES=true and FREE_UNLOCK=true the young tranche-1 paywalls also
 * render correctly (no localStorage injection, buy button active).
 */
export function buildTranche2Sellable() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wyr-t2-'));
  const wt = path.join(dir, 'wt');
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    try { fs.unlinkSync(path.join(wt, 'node_modules')); } catch {}
    try { execFileSync('git', ['worktree', 'remove', '--force', wt], { cwd: ROOT, stdio: 'ignore' }); } catch {}
    try { execFileSync('git', ['worktree', 'prune'], { cwd: ROOT, stdio: 'ignore' }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  };
  for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.once(sig, () => { cleanup(); process.exit(code); });
  try {
    execFileSync('git', ['worktree', 'add', '--detach', wt, 'HEAD'], { cwd: ROOT, stdio: 'ignore' });

    // Patch 1a: remove the !FREE_UNLOCK guard so localStorage is always readable.
    // Patch 1b: set FREE_UNLOCK = true so openTranchesFor receives testUnlockEnabled: true,
    //           which causes grantSets() to include the injected localStorage entitlements.
    //           Without this, testUnlocks is ignored and nextTranche.k stays 1, producing
    //           another tranche-1 screenshot instead of the tranche-2 paywall.
    const ctxFile = path.join(wt, 'contexts/UnlockedContext.tsx');
    const ctxOriginal = fs.readFileSync(ctxFile, 'utf8');
    let ctxPatched = ctxOriginal.replace(/if \(!FREE_UNLOCK\) return new Set\(\);[\r\n]+/, '');
    if (ctxPatched === ctxOriginal) throw new Error('!FREE_UNLOCK guard not found in contexts/UnlockedContext.tsx');
    ctxPatched = ctxPatched.replace('export const FREE_UNLOCK = WEB_FREE_UNLOCK;', 'export const FREE_UNLOCK = true;');
    if (!ctxPatched.includes('export const FREE_UNLOCK = true;')) throw new Error('FREE_UNLOCK constant not found in contexts/UnlockedContext.tsx');
    fs.writeFileSync(ctxFile, ctxPatched);

    // Patch 2: extend the sellable condition from k===1 to k<=2.
    const unlockFile = path.join(wt, 'app/unlock/[id].tsx');
    const unlockOriginal = fs.readFileSync(unlockFile, 'utf8');
    const unlockPatched = unlockOriginal.replace(
      /\(WEB_FREE_UI \|\| nextTranche\.k === 1\)/,
      '(WEB_FREE_UI || nextTranche.k <= 2)'
    );
    if (unlockPatched === unlockOriginal) throw new Error('sellable condition not found in app/unlock/[id].tsx');
    fs.writeFileSync(unlockFile, unlockPatched);

    // Patch 3: ensure SELLABLE_YOUNG_TRANCHES = true so the 9 young-category tranche-2 paywalls
    // show an active buy button (not "MORE AVAILABLE SOON"). The constant is already true on this
    // branch; the patch is a no-op in that case and only activates if someone sets it back to false.
    const questionsFile = path.join(wt, 'constants/questions.ts');
    const questionsOriginal = fs.readFileSync(questionsFile, 'utf8');
    if (!questionsOriginal.includes('SELLABLE_YOUNG_TRANCHES = true')) {
      const questionsPatched = questionsOriginal.replace(/SELLABLE_YOUNG_TRANCHES\s*=\s*false/, 'SELLABLE_YOUNG_TRANCHES = true');
      if (!questionsPatched.includes('SELLABLE_YOUNG_TRANCHES = true')) throw new Error('SELLABLE_YOUNG_TRANCHES not found in constants/questions.ts');
      fs.writeFileSync(questionsFile, questionsPatched);
    }

    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(wt, 'node_modules'));
    // Use expo export directly instead of `npm run build:web` so that pre-existing
    // data-mirror gaps (api/_lib/data.js vs constants/questions.ts) do not block screenshot
    // generation. The verify:data, sitemap and SEO-page scripts are not needed for paywall renders.
    const expoPath = path.join(wt, 'node_modules/.bin/expo');
    execFileSync(expoPath, ['export', '--clear', '--platform', 'web'], {
      cwd: wt,
      stdio: 'inherit',
      env: { ...process.env, EXPO_PUBLIC_DEPLOY_ENV: 'development', EXPO_PUBLIC_RC_WEB_KEY: 'rcb_sb_screenshot' },
    });
    execFileSync(process.execPath, [path.join(wt, 'scripts/web-export-compat.mjs')], { cwd: wt, stdio: 'inherit' });
  } catch (e) {
    cleanup();
    throw e;
  }
  return { dist: path.join(wt, 'dist'), cleanup };
}

/**
 * Build the web app in a temporary git worktree of HEAD with SELLABLE_YOUNG_TRANCHES = true.
 * Returns { dist, cleanup }. The caller's working tree is not touched.
 */
export function buildYoungSellable() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wyr-young-'));
  const wt = path.join(dir, 'wt');
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    try { fs.unlinkSync(path.join(wt, 'node_modules')); } catch {}
    try { execFileSync('git', ['worktree', 'remove', '--force', wt], { cwd: ROOT, stdio: 'ignore' }); } catch {}
    try { execFileSync('git', ['worktree', 'prune'], { cwd: ROOT, stdio: 'ignore' }); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  };
  for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.once(sig, () => { cleanup(); process.exit(code); });
  try {
    execFileSync('git', ['worktree', 'add', '--detach', wt, 'HEAD'], { cwd: ROOT, stdio: 'ignore' });
    const file = path.join(wt, 'constants/questions.ts');
    const original = fs.readFileSync(file, 'utf8');
    if (!original.includes('SELLABLE_YOUNG_TRANCHES = true')) {
      const patched = original.replace(/SELLABLE_YOUNG_TRANCHES\s*=\s*false/, 'SELLABLE_YOUNG_TRANCHES = true');
      if (!patched.includes('SELLABLE_YOUNG_TRANCHES = true')) throw new Error('SELLABLE_YOUNG_TRANCHES not found in constants/questions.ts');
      fs.writeFileSync(file, patched);
    }
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(wt, 'node_modules'));
    const expoPathY = path.join(wt, 'node_modules/.bin/expo');
    execFileSync(expoPathY, ['export', '--clear', '--platform', 'web'], {
      cwd: wt,
      stdio: 'inherit',
      env: { ...process.env, EXPO_PUBLIC_DEPLOY_ENV: 'development', EXPO_PUBLIC_RC_WEB_KEY: 'rcb_sb_screenshot' },
    });
    execFileSync(process.execPath, [path.join(wt, 'scripts/web-export-compat.mjs')], { cwd: wt, stdio: 'inherit' });
  } catch (e) {
    cleanup();
    throw e;
  }
  return { dist: path.join(wt, 'dist'), cleanup };
}

/** Answer the "Grown-ups only" sum the way a person would. */
async function passGate(page) {
  if (!(await page.getByText('Grown-ups only').count())) return;
  const prompt = await page.getByText(/^\d+ \+ \d+ \+ \d+ = \?$/).first().innerText();
  const sum = prompt.match(/\d+/g).slice(0, 3).reduce((a, b) => a + Number(b), 0);
  await page.getByPlaceholder('Answer').fill(String(sum));
  await page.getByRole('button', { name: 'CONTINUE' }).click();
  await page.waitForTimeout(1500);
}

async function main() {
  const youngSellable = process.argv.includes('--young-sellable');
  const t2Sellable = process.argv.includes('--t2-sellable');
  // --dist=<path>: skip the worktree build and render from a pre-built patched dist directly.
  // Useful when the build must run with cwd=project-root (e.g. metro symlink resolution issues).
  const distFlag = process.argv.find((a) => a.startsWith('--dist='));
  const prebuiltDist = distFlag ? distFlag.slice('--dist='.length) : null;
  // Combined mode uses buildTranche2Sellable, which already applies SELLABLE_YOUNG_TRANCHES=true,
  // so it correctly renders both young-t1 and young-t2 (and adult-t2) shots in one pass.
  const build = prebuiltDist ? null : (t2Sellable ? buildTranche2Sellable() : (youngSellable ? buildYoungSellable() : null));
  try {
    const failed = await render(build ? build.dist : prebuiltDist || process.env.DIST || path.join(ROOT, 'dist'), youngSellable, t2Sellable);
    if (failed) process.exitCode = 1;
  } finally {
    if (build) build.cleanup();
  }
}

async function render(distDir, youngSellable, t2Sellable = false) {
  DIST = fs.realpathSync(path.resolve(distDir));
  const server = http.createServer((req, res) => {
    let u;
    try { u = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
    const f = [u, resolve(u)].flatMap((p) => [path.join(DIST, p), path.join(DIST, p) + '.html']).map(inDist).find(Boolean);
    if (!f) { res.writeHead(404); return res.end(); }
    const type = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json' }[path.extname(f)];
    res.writeHead(200, type ? { 'content-type': type } : {});
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); // loopback only
  const host = `http://127.0.0.1:${server.address().port}`;

  fs.mkdirSync(OUT, { recursive: true });
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  let failed = 0;
  for (const shot of shotPlan(spec.products, { youngSellable, t2Sellable })) {
    if (!shot.renderable) {
      if (shot.isTranche2) console.log(`SKIP ${shot.productId}: needs --t2-sellable`);
      else console.log(`SKIP ${shot.productId}: needs --young-sellable`);
      continue;
    }
    // 430x932 CSS px at 3x = 1290x2796, the iPhone 6.7" screenshot size.
    const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, colorScheme: 'light' });
    const page = await ctx.newPage();
    // Belt and braces: nothing leaves the machine (no RevenueCat, no analytics).
    await page.route('**/*', (route) => (route.request().url().startsWith(host) ? route.continue() : route.abort()));
    // Tranche-2 shots: inject tranche-1 entitlement into localStorage before the page loads.
    // The t2 dist has the !FREE_UNLOCK guard removed (loadFromStorage reads unconditionally)
    // and the sellable condition extended to k<=2, so the page shows the tranche-2 paywall
    // with an active buy button.
    if (shot.isTranche2) {
      const entitlementId = `cat_${shot.route.replace('/unlock/', '')}_1`;
      await page.addInitScript((id) => {
        try { localStorage.setItem('wyr_unlocked_categories', JSON.stringify([id])); } catch {}
      }, entitlementId);
    }
    await page.goto(host + shot.route, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await passGate(page);
    if (shot.productId === 'wyr_premium_all') {
      // The pack button, with the category price and buy button above it.
      await page.getByText(/unlock every category/i).first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
    } else {
      // For tranche-2 shots the IAP displayName has ": Part 2" which is not on the page;
      // scroll to the base category label instead (strip the " Part N" suffix).
      const scrollTarget = shot.isTranche2
        ? shot.displayName.replace(/: Part \d+$/, '')
        : shot.displayName;
      // Start the frame at the line naming the category, so the category name, price and buy button all show.
      await page.getByText(scrollTarget).first().evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await page.mouse.wheel(0, -120);
    }
    await page.waitForTimeout(300);
    const text = await page.innerText('body');
    const bad = FORBIDDEN.filter((t) => text.includes(t));
    // mustShow entries prefixed 'page:' are verified against full-page text (element may be below fold).
    // All other entries must be visible in the captured frame.
    const missing = [];
    for (const t of [...shot.mustShow, shot.productId === 'wyr_premium_all' ? null : 'MORE CONVERSATIONS'].filter(Boolean)) {
      if (t.startsWith('page:')) {
        if (!text.includes(t.slice('page:'.length))) missing.push(t.slice('page:'.length));
        continue;
      }
      const box = await page.getByText(t, { exact: false }).first().boundingBox().catch(() => null);
      if (!box || box.y < 0 || box.y + box.height > 932) missing.push(t);
    }
    const file = path.join(OUT, `${shot.productId}.png`);
    if (missing.length || bad.length || new URL(page.url()).pathname !== shot.route) {
      failed++;
      console.error(`FAIL ${shot.productId}: missing ${JSON.stringify(missing)}, forbidden ${JSON.stringify(bad)}, at ${page.url()}`);
    } else {
      await page.screenshot({ path: file });
      console.log(`wrote ${path.relative(ROOT, file)} (${shot.route})`);
    }
    await ctx.close();
  }
  await browser.close();
  server.close();
  return failed;
}

if (import.meta.url === `file://${process.argv[1]}`) main();
