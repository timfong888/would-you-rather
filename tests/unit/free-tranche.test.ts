import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COPY } from '../../constants/copy';
import {
  CATEGORIES,
  getNextTranche,
  getTranches,
  hasLockedRemaining,
  isTrancheStart,
  trancheSize,
} from '../../constants/questions';

const adult = CATEGORIES.filter((c) => c.audience === 'adult');
const td = adult.find((c) => c.id === 'tech-dystopia')!;
const hl = adult.find((c) => c.id === 'high-life')!;

/** Source without comments, so only strings and code are checked. */
const code = (path: string) =>
  readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('tranche copy is derived from the counts', () => {
  assert.equal(COPY.lockedBanner(5, 35), '✓ 5 free dilemmas · 👑 35 more to unlock');
  assert.equal(COPY.moreDilemmas(20), '👑 20 MORE DILEMMAS');
  assert.equal(COPY.openNext(15), 'Open the next 15 questions');
  assert.equal(COPY.openNextShort(20), 'OPEN THE NEXT 20');
});

test('the category, paywall and complete screens have no PREMIUM or EXPANSION wording and no bare FREE pill', () => {
  for (const f of ['app/categories/[id].tsx', 'app/unlock/[id].tsx', 'app/complete/[id].tsx', 'constants/copy.ts']) {
    const src = code(f);
    assert.doesNotMatch(src, /PREMIUM|EXPANSION|[Ee]xpansion pack/, f);
    assert.doesNotMatch(src, />\s*FREE\s*</, `${f} has a bare FREE label`);
  }
});

test('no screen reads the category tier any more', () => {
  for (const f of ['app/categories/[id].tsx', 'app/unlock/[id].tsx', 'app/complete/[id].tsx', 'app/game/[id].tsx', 'app/results/[id].tsx']) {
    assert.doesNotMatch(code(f), /\.tier\b/, f);
  }
});

test('next tranche: tranche rule (#238) — tranche 1 covers 6-20, tranche 2 covers 21-35', () => {
  assert.deepEqual(getNextTranche(td, false), { k: 1, first: 6, last: 20 }, 'td tranche 1');
  assert.equal(trancheSize(getNextTranche(td, false)!), 15);
  assert.deepEqual(getNextTranche(td, new Set([1])), { k: 2, first: 21, last: 35 }, 'td tranche 2 is next (capped at 35)');
  assert.equal(getNextTranche(td, new Set([1, 2])), undefined, 'all tranches owned');
  assert.equal(getNextTranche(td, true), undefined);
  assert.deepEqual(getNextTranche(hl, new Set([1])), { k: 2, first: 21, last: 35 }, 'hl has tranche 2 (35q)');
  assert.equal(trancheSize(getNextTranche(hl, false)!), 15);
});

test('hasLockedRemaining: tranche 1 purchase leaves tranche 2 locked; all tranches owned clears it', () => {
  assert.equal(hasLockedRemaining(td, false), true);
  assert.equal(hasLockedRemaining(td, new Set([1])), true, 'td tranche 2 still locked after tranche 1');
  assert.equal(hasLockedRemaining(td, new Set([1, 2])), false, 'both tranches owned');
  assert.equal(hasLockedRemaining(td, true), false);
  assert.equal(hasLockedRemaining(hl, new Set([1])), true, 'hl tranche 2 still locked after tranche 1 (hl now has 35q)');
  assert.equal(hasLockedRemaining(hl, false), true);
});

test('the complete-screen step happens at question 6; multi-tranche categories also step at index 20 (#238)', () => {
  for (const c of adult) {
    assert.equal(isTrancheStart(c, 5), true, c.id);
    assert.equal(isTrancheStart(c, 0), false, c.id);
    assert.equal(isTrancheStart(c, 4), false, c.id);
    // multi-tranche (40q): tranche 2 starts at index 20; single-tranche (20q): no second boundary
    assert.equal(isTrancheStart(c, 20), getTranches(c).length > 1, `${c.id} index 20`);
  }
  const kids = CATEGORIES.find((c) => c.audience === 'kids')!;
  assert.equal(isTrancheStart(kids, 5), true, 'kids use the same step as grown-ups');
});

// ---- web free unlock: one tap, one tranche (Tim, 2026-11-25) and the other F2 fixes ----
import { holdsAnyTranche, openTranchesFor } from '../../lib/access';
import type { AccessState } from '../../lib/access';
import {
  PUBLIC_QUESTION_COUNTS,
  getCategoryQuestions,
  getPublicQuestionCount,
  getPublicQuestions,
  isQuestionLocked,
  isQuestionPublic,
} from '../../constants/questions';

const webState = (grants: string[], enabled = true): AccessState => ({
  ownerAccess: false,
  entitlements: new Set(),
  testUnlocks: new Set(grants),
  testUnlockEnabled: enabled,
});

test('web free unlock: cat_<id>_1 opens tranche 1 only; cat_<id>_2 opens tranche 2 only', () => {
  const none = openTranchesFor(webState([]), td) as Set<number>;
  assert.deepEqual([...none], []);
  const tapT1 = openTranchesFor(webState(['cat_tech-dystopia_1']), td);
  assert.ok(tapT1 instanceof Set);
  assert.ok((tapT1 as Set<number>).has(1), 'tranche 1 open');
  assert.equal((tapT1 as Set<number>).has(2), false, 'tranche 2 not opened by cat_tech-dystopia_1');
  const tapT2 = openTranchesFor(webState(['cat_tech-dystopia_2']), td);
  assert.ok((tapT2 as Set<number>).has(2), 'tranche 2 open');
  assert.equal((tapT2 as Set<number>).has(1), false, 'tranche 1 not opened by cat_tech-dystopia_2');
});

test('web free unlock: cat_<id>_1 opens tranche 1 only; hl has 2 tranches (35q) so t2 stays locked; bare-id grants no tranches; premium_all returns Set({1})', () => {
  const hlAfterT1 = openTranchesFor(webState(['cat_high-life_1']), hl) as Set<number>;
  assert.equal(hasLockedRemaining(hl, hlAfterT1), true, 'hl has 2 tranches (35q); cat_high-life_1 leaves t2 locked');
  // Both tranches open everything in hl
  const hlBoth = openTranchesFor(webState(['cat_high-life_1', 'cat_high-life_2']), hl) as Set<number>;
  assert.equal(hasLockedRemaining(hl, hlBoth), false, 'both tranches open all of hl');
  // bare id in testUnlocks grants no tranches
  const bareOpen = openTranchesFor(webState(['tech-dystopia']), td);
  assert.ok(bareOpen instanceof Set, 'returns Set');
  assert.deepEqual([...(bareOpen as Set<number>)], [], 'bare id test unlock grants no tranches');
  // premium_all returns Set({1}) for multi-tranche categories — not true
  const packOpen = openTranchesFor(webState(['premium_all']), td);
  assert.ok(packOpen instanceof Set, 'premium_all returns Set not true (#238)');
  assert.ok((packOpen as Set<number>).has(1), 'premium_all opens tranche 1');
  assert.deepEqual([...(openTranchesFor(webState(['cat_tech-dystopia_1'], false), td) as Set<number>)], [], 'ignored when the free unlock is off');
});

test('restore wording counts the category entitlement or premium_all', () => {
  assert.equal(holdsAnyTranche(['cat_tech-dystopia_1'], 'tech-dystopia'), true);
  assert.equal(holdsAnyTranche(['premium_all'], 'tech-dystopia'), true);
  assert.equal(holdsAnyTranche(['cat_tech-dystopia_2'], 'tech-dystopia'), false, 'tranche-2 entitlement does not match tranche-1 check');
  assert.equal(holdsAnyTranche(['cat_high-life_1'], 'tech-dystopia'), false, 'different category');
  assert.equal(holdsAnyTranche(['cat_tech-dystopia-x'], 'tech-dystopia'), false);
  assert.equal(holdsAnyTranche([], 'tech-dystopia'), false);
});

test('the public (SEO) set is pinned per category and does not move with tier or the free count', () => {
  for (const c of CATEGORIES) {
    const pinned = PUBLIC_QUESTION_COUNTS[c.id];
    assert.ok(pinned !== undefined, `${c.id} has no pinned public count`);
    const n = getCategoryQuestions(c.id).length;
    assert.equal(getPublicQuestionCount(c), Math.min(pinned, n), c.id);
    for (const tier of ['free', 'premium'] as const) {
      assert.equal(getPublicQuestionCount({ ...c, tier }), getPublicQuestionCount(c), `${c.id} retagged ${tier}`);
    }
    assert.equal(getPublicQuestions(c).length, getPublicQuestionCount(c), c.id);
  }
  // Tim, 2026-11-25: questions 6 to 20 of the four categories stay public.
  for (const id of ['moral-compass', 'social-blunders', 'career-climber', 'tech-dystopia'] as const) {
    const c = adult.find((x) => x.id === id)!;
    assert.equal(getPublicQuestionCount(c), 20, id);
    assert.equal(isQuestionPublic(c, 19), true, id);
    assert.equal(isQuestionPublic(c, 20), false, id);
  }
  for (const id of ['high-life', 'midnight-secrets', 'time-traveler', 'deep-desires', 'wildest-dreams'] as const) {
    assert.equal(getPublicQuestionCount(adult.find((x) => x.id === id)!), 3, id);
  }
});

test('the home count is the grown-up questions, matching its 9 categories', () => {
  const src = code('app/index.tsx');
  assert.match(src, /TOTAL_QUESTIONS = GROWNUP_CATEGORIES\.reduce/);
  assert.equal(adult.reduce((sum, c) => sum + getCategoryQuestions(c.id).length, 0), 335);
});

// ── Sinatra findings on #242 ────────────────────────────────────────────────
import { endsOpenSet, hasAnyTranche } from '../../constants/questions';

test('settings lists a category when any tranche is owned, including web per-tranche unlocks', () => {
  assert.equal(hasAnyTranche(false), false);
  assert.equal(hasAnyTranche(new Set<number>()), false);
  assert.equal(hasAnyTranche(new Set([1])), true);
  assert.equal(hasAnyTranche(new Set([2])), true);
  assert.equal(hasAnyTranche(true), true);
  const src = code('app/settings.tsx');
  assert.match(src, /hasAnyTranche\(openTranches\(cat\)\)/);
  assert.doesNotMatch(src, /isUnlocked\(cat\.id\)/);
});

test('only the last open question before the paid part goes to the complete screen', () => {
  const none = new Set<number>();
  assert.equal(endsOpenSet(td, 4, none), true); // Q5 -> Q6 locked
  assert.equal(endsOpenSet(td, 19, new Set([1])), true); // tranche 1 owned: Q20 -> Q21 is locked (tranche 2 paywall)
  assert.equal(endsOpenSet(td, 19, none), false); // share recipient on locked Q20: Q21 is not the start of the paid part
  assert.equal(endsOpenSet(td, 5, none), false); // locked current question
  const game = code('app/game/[id].tsx');
  const results = code('app/results/[id].tsx');
  assert.match(game, /endsOpenSet\(category, currentIdx, openTranches\(category\)\)/);
  assert.match(results, /endsOpenSet\(category, currentIdx, openTranches\(category\)\)/);
});

test('complete screen does not call bought questions free', () => {
  const src = code('app/complete/[id].tsx');
  assert.doesNotMatch(src, /played all \$\{completedCount\} free/);
  assert.match(src, /played all \$\{completedCount\} \$\{category\.label\}/);
});

// ── Review findings on 1108b6e (restore rule, overlay, stale strings, marker guard) ──
import { restoreOpensTranche } from '../../lib/access';
import { readdirSync, statSync } from 'node:fs';

test('restore succeeds only when the restored entitlements open the category the paywall offers', () => {
  const T = td;
  assert.equal(restoreOpensTranche(['cat_tech-dystopia_1'], T, 1), true);
  assert.equal(restoreOpensTranche(['cat_tech-dystopia_2'], T, 1), false, 'part-2 id does not restore tranche 1');
  assert.equal(restoreOpensTranche(['premium_all'], T, 1), true);
  assert.equal(restoreOpensTranche(['cat_high-life_1'], T, 1), false); // another category
  assert.equal(restoreOpensTranche([], T, 1), false);
  assert.equal(restoreOpensTranche(['cat_tech-dystopia-x'], T, 1), false);
  // kids: premium_all now opens their tranche 1 (#238)
  const kid = CATEGORIES.find((c) => c.audience !== 'adult')!;
  assert.equal(restoreOpensTranche([`cat_${kid.id}_1`], kid, 1), true);
  assert.equal(restoreOpensTranche(['premium_all'], kid, 1), true, 'premium_all opens kids tranche 1 (#238)');
  assert.equal(restoreOpensTranche([], kid, 1), false);
  const src = code('app/unlock/[id].tsx');
  assert.match(src, /restoreOpensTranche\(active, category, nextTranche\?\.k \?\? 1\)/);
  assert.doesNotMatch(src, /holdsAnyTranche/);
  assert.equal(COPY.restoredNotIncluded, 'Your purchases were restored, but they do not include this upgrade.');
});

test('bare category id in testUnlocks grants no tranches; cat_<id>_1 test unlock opens tranche 1', () => {
  const state = { ownerAccess: false, entitlements: new Set<string>(), testUnlocks: new Set([td.id]), testUnlockEnabled: true };
  const open = openTranchesFor(state, td);
  assert.ok(open instanceof Set);
  assert.equal((open as Set<number>).size, 0, 'bare id test unlock grants no tranches');
  const off = openTranchesFor({ ...state, testUnlockEnabled: false }, td);
  assert.equal((off as Set<number>).size, 0);
  const t1state = { ...state, testUnlocks: new Set([`cat_${td.id}_1`]) };
  const t1open = openTranchesFor(t1state, td);
  assert.ok((t1open as Set<number>).has(1), 'cat_<id>_1 test unlock opens tranche 1');
  assert.equal((t1open as Set<number>).has(2), false, 'cat_<id>_1 test unlock does not open tranche 2');
  const all = openTranchesFor({ ...state, testUnlocks: new Set(['premium_all']) }, td);
  assert.ok(all instanceof Set, 'premium_all returns Set not true (#238)');
  assert.ok((all as Set<number>).has(1), 'premium_all opens tranche 1');
});

test('the success overlay names the tranche that opened, not the whole category', () => {
  assert.equal(COPY.unlockedBody(20), '20 more dilemmas are now yours to explore.');
  const src = code('app/unlock/[id].tsx');
  assert.doesNotMatch(src, /Category Unlocked!/);
  assert.doesNotMatch(src, /All \{questions\.length\} dilemmas/);
  assert.match(src, /COPY\.unlockedBody\(purchasedSizeRef\.current\)/);
});

test('stale strings are gone', () => {
  assert.doesNotMatch(code('app/unlock/[id].tsx'), /ONE-TIME CATEGORY UNLOCK/);
  assert.doesNotMatch(code('app/settings.tsx'), /Every pack and expansion/);
  const doc = readFileSync('docs/payments.md', 'utf8');
  assert.doesNotMatch(doc, /the price reads "Free"/);
  assert.match(doc, /\$1\.99 with "FREE FOR NOW/);
});

function appFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = `${dir}/${f}`;
    return statSync(p).isDirectory() ? appFiles(p) : /\.tsx?$/.test(p) ? [p] : [];
  });
}

test('every app file that carries the FREE FOR NOW marker tests the env flag inline', () => {
  const offenders = appFiles('app').filter((p) => {
    const src = code(p);
    return /free for now/i.test(src) && !/process\.env\.EXPO_PUBLIC_WEB_FREE_UNLOCK === '1'/.test(src);
  });
  assert.deepEqual(offenders, []);
});

test('the all-categories unlock reports what it opens, not one tranche', () => {
  const src = code('app/unlock/[id].tsx');
  // Pack (#238) opens tranche 1 only (6-20), not all remaining questions.
  // Both buy and free-unlock paths must use nextSize, never remainingLocked for the pack.
  assert.doesNotMatch(src, /purchasedSizeRef\.current = kind === 'all' \? remainingLocked/);
  assert.equal((src.match(/purchasedSizeRef\.current = /g) ?? []).length, 4);
  assert.match(src, /^        purchasedSizeRef\.current = nextSize;$/m); // restore branch, indented with its block
});

// ── Follow-up batch on 4f4560c: late redirect, completed count, owner code, wording ──
import { offeredTrancheOpen } from '../../lib/access';
import { openPrefixCount } from '../../constants/questions';

test('a late entitlement for the category the paywall offered ends the paywall', () => {
  assert.equal(offeredTrancheOpen(new Set([1]), 1), true);
  assert.equal(offeredTrancheOpen(new Set([2]), 1), false);
  assert.equal(offeredTrancheOpen(new Set<number>(), 1), false);
  assert.equal(offeredTrancheOpen(false, 1), false);
  assert.equal(offeredTrancheOpen(true, 2), true);
  assert.equal(offeredTrancheOpen(new Set([1]), undefined), false);
  const src = code('app/unlock/[id].tsx');
  assert.match(src, /offeredKRef\.current = nextTranche\?\.k \?\? 1;/);
  assert.match(src, /const unlockedNow = nothingToSell \|\| offeredTrancheOpen\(access, offeredKRef\.current\);/);
});

test('completed count is the open run from question 1, not every accessible question', () => {
  const n = getCategoryQuestions(td.id).length;
  assert.equal(openPrefixCount(td, false), 5);
  assert.equal(openPrefixCount(td, new Set([1])), 20, 'tranche 1 opens Q1-Q20 prefix');
  assert.equal(openPrefixCount(td, new Set([1, 2])), 35, 'both tranches open prefix to 35 (q36-40 held for t3)');
  assert.equal(openPrefixCount(td, true), n);
  assert.equal(openPrefixCount(td, new Set([2])), 5, 'owning only tranche 2 leaves the prefix at 5');
  assert.match(code('app/complete/[id].tsx'), /const completedCount = openPrefixCount\(category, access\);/);
});

test('owner-code redemption sets the start question and says everything is unlocked', () => {
  const src = code('app/unlock/[id].tsx');
  const owner = src.slice(src.indexOf('const handleRedeemCode'), src.indexOf('const spinAnim'));
  assert.match(owner, /purchasedStartRef\.current = trancheStart;/);
  assert.match(owner, /purchasedAllRef\.current = true;/);
  assert.equal(COPY.everythingUnlocked, 'Everything is unlocked.');
  assert.match(src, /purchasedAllRef\.current \? COPY\.everythingUnlocked : COPY\.unlockedBody\(purchasedSizeRef\.current\)/);
  // Pack does NOT set purchasedAllRef = true; only owner code does (pack opens tranche 1 only).
  assert.doesNotMatch(src, /purchasedAllRef\.current = kind === 'all';/);
  assert.match(src, /purchasedAllRef\.current = false;/);
});

test('the access.ts comment matches the behaviour (#238 tranche rule)', () => {
  const access = readFileSync('lib/access.ts', 'utf8');
  // Tranche rule: access.ts delegates to tranche-rule.ts for entitlement ids
  assert.match(access, /trancheEntitlementId|isPremiumAllTranche/);
  assert.doesNotMatch(access, /D22 #255.*opens every question/);
});

test('the iOS smoke flow asserts the paywall strings the app actually shows (#238)', () => {
  const flow = readFileSync('.maestro/adult-paywall-smoke.yaml', 'utf8');
  const src = code('app/unlock/[id].tsx');
  // eyebrow
  assert.match(flow, /visible: "MORE DILEMMAS"/);
  assert.match(src, /^\s*MORE DILEMMAS$/m);
  assert.doesNotMatch(flow, /PREMIUM ACCESS|EXPANSION PACK/);
  // CTA label: the flow's pattern must match what the button announces
  const cta = flow.match(/element: "(Open the next \[0-9\]\+ questions for\.\*)"/);
  assert.ok(cta, 'flow scrolls to the tranche CTA');
  assert.match(`${COPY.openNext(15)} for $1.99`, new RegExp(`^${cta![1]}$`));
  assert.match(src, /\$\{COPY\.openNext\(nextSize\)\} for \$\{shownPrice\}/);
  assert.doesNotMatch(flow, /Unlock \[0-9\]\+ more dilemmas/);
  // restore
  assert.match(flow, /assertVisible: "Restore previous purchases"/);
  assert.match(src, /accessibilityLabel="Restore previous purchases"/);
});

// ---- review of #251: a kids or teen paywall sells nothing and never offers the grown-up pack ----
import { isTrancheSellable, offersAllCategoriesPack } from '../../constants/questions';

test('F5b: kids and teen sell like grown-up categories and now offer the grown-up pack (#238 opens kids tranche 1)', () => {
  const young = CATEGORIES.filter((c) => c.audience !== 'adult');
  assert.ok(young.length >= 9);
  for (const c of young) {
    for (const t of getTranches(c)) assert.equal(isTrancheSellable(c), true, `${c.id} tranche ${t.k}`);
    assert.equal(offersAllCategoriesPack(c), true, `${c.id} pack opens its tranche 1 (#238)`);
  }
  assert.equal(getTranches(td).length, 2, 'td is multi-tranche (#238)');
  assert.equal(isTrancheSellable(td), true);
  for (const c of adult) assert.equal(offersAllCategoriesPack(c), true, c.id);
});

test('the paywall, category and complete screens decide "sellable" with isTrancheSellable, and the pack CTA is grown-up only', () => {
  for (const f of ['app/unlock/[id].tsx', 'app/categories/[id].tsx', 'app/complete/[id].tsx']) {
    const src = code(f);
    assert.match(src, /isTrancheSellable\(/, f);
  }
  const unlock = code('app/unlock/[id].tsx');
  assert.match(unlock, /offersAllCategoriesPack\(category\) && nextTranche\?\.k === 1 && \(purchasesAvailable \|\| WEB_FREE_UI\)/);
  // The only place the pack is offered or bought is behind that guard.
  assert.equal((unlock.match(/Or unlock every category/g) ?? []).length, 1);
  assert.ok(unlock.indexOf('offersAllCategoriesPack(category)') < unlock.indexOf('Or unlock every category'));
  for (const f of ['app/categories/[id].tsx', 'app/complete/[id].tsx']) {
    assert.doesNotMatch(code(f), /unlock every category|handleBuy\('all'\)|PRODUCT_ALL/i, `${f} has no all-categories purchase`);
  }
});
