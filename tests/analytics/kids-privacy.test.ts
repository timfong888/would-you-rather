// Kids routes collect and persist nothing (#51, #65, Vercel Security Review on #85).
// Runs with tests/tsconfig.analytics.json, which swaps react-native and PostHog for stubs.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { local, session, writes, go } from './_setup';
import { calls } from '../stubs/posthog';
import * as analytics from '../../lib/analytics';

// A fresh page load = reset the module state (storage persists, like a browser).
const load = async () => {
  analytics.__resetForTests();
  return analytics;
};

beforeEach(() => {
  analytics.__resetForTests();
  local.clear(); session.clear(); writes.length = 0; calls.length = 0;
  go('/');
});

const captures = () => calls.filter((c) => c.op === 'capture');
const sentProps = () => captures().map((c) => c.args[1] as Record<string, unknown>);

test('fresh kids landing: no attribution, IDs, storage writes or PostHog calls; later pages never see the kids landing', async () => {
  go('/game/kf-1', '?utm_campaign=kidscampaign', 'https://www.google.com/');
  const a = await load();
  assert.equal(a.ensureSessionInit(), null);
  a.syncKidsMode('/game/kf-1');
  const { id } = a.getOrCreateVisitorId(); // what flushPendingVotes / castVote call
  assert.ok(id);
  a.track('page_view', { path: '/game/kf-1' });
  a.trackVoteForActivation();
  assert.deepEqual(writes, [], 'no localStorage/sessionStorage writes on a kids route');
  assert.equal(local.size + session.size, 0);
  assert.equal(calls.length, 0, 'PostHog is not even initialised');
  assert.equal(a.getOrCreateVisitorId().id, id, 'the id lives only in memory for this page load');

  // Client-side navigation to Settings, then a track.
  go('/settings');
  a.syncKidsMode('/settings');
  a.track('page_view', { path: '/settings' });
  const props = sentProps().at(-1)!;
  for (const k of ['first_landing_path', 'first_utm_campaign', 'first_channel', 'first_referring_domain', 'utm_campaign', 'landing_path', 'referrer']) {
    assert.ok(!(k in props), `${k} must not be sent after leaving a kids landing`);
  }
  assert.ok(!local.has('wyr_first_touch'), 'no first touch persisted from the kids visit');
  assert.ok(![...local.values(), ...sentProps().map((p) => JSON.stringify(p))].some((v) => v.includes('kf-1') || v.includes('kidscampaign')));
});

test('a later non-kids visit records its own first touch, not the kids landing', async () => {
  go('/game/kf-2', '?utm_campaign=kidscampaign');
  let a = await load();
  a.syncKidsMode('/game/kf-2');
  a.track('page_view', { path: '/game/kf-2' });
  // Later visit (new page load) on an adult page, from Bing.
  go('/questions-for-couples', '', 'https://www.bing.com/');
  a = await load();
  a.syncKidsMode('/questions-for-couples');
  const s = a.ensureSessionInit()!;
  assert.equal(s.attribution.landing_path, '/questions-for-couples');
  a.track('page_view', { path: '/questions-for-couples' });
  const p = sentProps().at(-1)!;
  assert.equal(p.first_landing_path, '/questions-for-couples');
  assert.equal(p.first_channel, 'organic_search');
  assert.ok(!JSON.stringify(p).includes('kf-2'));
});

test('a first touch stored by an older build with a kids landing is discarded, not sent', async () => {
  local.set('wyr_first_touch', JSON.stringify({ channel: 'organic_search', landing_path: '/would-you-rather-questions-for-kids', utm_campaign: 'kids' }));
  go('/', '', '');
  const a = await load();
  a.ensureSessionInit();
  a.track('page_view', { path: '/' });
  const p = sentProps().at(-1)!;
  assert.ok(!JSON.stringify(p).includes('kids'));
  assert.equal(p.first_landing_path, '/');
});

test('adult page then client-side navigation into a kids page: capture stops, PostHog is reset, persisted IDs are cleared', async () => {
  go('/questions-for-couples', '?utm_campaign=adult', 'https://www.google.com/');
  const a = await load();
  a.syncKidsMode('/questions-for-couples');
  const s = a.ensureSessionInit()!;
  a.track('page_view', { path: '/questions-for-couples' });
  assert.equal(captures().length, 1);
  assert.ok(local.get('wyr_visitor_id'));
  local.set('ph_phc_test_posthog', '{"distinct_id":"x"}');

  go('/would-you-rather-questions-for-kids');
  a.syncKidsMode('/would-you-rather-questions-for-kids');
  assert.ok(calls.some((c) => c.op === 'optOut') && calls.some((c) => c.op === 'shutdown'), 'client opted out and shut down');
  assert.ok(!calls.some((c) => c.op === 'reset'), 'reset() would clear the opt-out and restart flag requests');
  assert.ok(!local.has('wyr_visitor_id') && !local.has('ph_phc_test_posthog'), 'persisted IDs cleared');
  const before = captures().length;
  const inits = calls.filter((c) => c.op === 'init').length;
  a.track('page_view', { path: '/would-you-rather-questions-for-kids' });
  assert.equal(calls.filter((c) => c.op === 'init').length, inits, 'no new PostHog client on a kids route');
  a.track('question_answered', { question_id: 'kf-3' });
  assert.equal(captures().length, before, 'nothing captured on the kids page');
  assert.notEqual(a.getOrCreateVisitorId().id, s.visitorId, 'kids pages never reuse the adult id');
  assert.ok(!local.has('wyr_visitor_id'));

  // Back to an adult page: capture resumes without the adult first-touch or the old referrer.
  go('/categories');
  a.syncKidsMode('/categories');
  a.track('page_view', { path: '/categories' });
  assert.ok(calls.some((c) => c.op === 'optIn'), 'the recreated client is opted back in on an allowed page');
  const p = sentProps().at(-1)!;
  assert.ok(!('first_utm_campaign' in p) && !('referrer' in p));
});

test('the provider is told when the allowed session ends and when a new one starts (kids landing -> adult page; adult -> kids -> adult)', async () => {
  // Kids landing: no session. Then client-side navigation to an adult page creates one.
  go('/game/kf-1');
  const a = await load();
  const seen: (string | null)[] = [];
  a.subscribeSession((s) => seen.push(s ? s.visitorId : null));
  assert.equal(a.ensureSessionInit(), null);
  assert.equal(a.getSession(), null);
  go('/settings');
  a.syncKidsMode('/settings');
  a.track('page_view', { path: '/settings' });
  const first = a.getSession()!;
  assert.ok(first.visitorId, 'a visitor id exists once an allowed page is reached');
  assert.equal(first.attribution.channel, 'internal', 'not counted as an acquisition');
  assert.deepEqual(seen, [first.visitorId]);

  // Adult -> kids -> adult: the provider hears about the end and the new session.
  go('/game/kf-3');
  a.syncKidsMode('/game/kf-3');
  go('/categories');
  a.syncKidsMode('/categories');
  a.track('page_view', { path: '/categories' });
  const second = a.getSession()!;
  assert.deepEqual(seen, [first.visitorId, null, second.visitorId]);
  assert.notEqual(second.visitorId, first.visitorId, 'a new anonymous id after kids pages');
});

test('a fresh document on an allowed route, opened from a kids page, sends no kids browsing path (Vercel Security Review on #85)', async () => {
  // New tab / full navigation from /game/kf-2: the in-memory kids flag starts false, the referrer is the kids URL.
  go('/categories', '', 'https://www.wouldyourather.fyi/game/kf-2');
  const a = await load();
  const s = a.ensureSessionInit()!;
  assert.ok(s, 'an allowed page gets a session');
  const blob = JSON.stringify([s.attribution, ...sentProps(), ...calls.map((c) => c.args)]);
  assert.ok(!/kf-|kids/.test(blob), 'no kids path anywhere in what is sent: ' + blob);
  assert.ok(!('referrer' in s.attribution), 'the kids referrer is dropped');
  // An adult same-site referrer keeps only the origin.
  analytics.__resetForTests(); calls.length = 0; local.clear(); session.clear();
  go('/categories', '', 'https://www.wouldyourather.fyi/game/sb-1?x=1');
  const b = (await load()).ensureSessionInit()!;
  assert.equal(b.attribution.referrer, 'https://www.wouldyourather.fyi');
});

test('kids routes keep no first touch, activation counter, visitor id or ph_* keys, including a late shutdown flush', async () => {
  go('/categories', '?utm_source=news');
  const a = await load();
  a.ensureSessionInit();
  a.track('page_view', { path: '/categories' });
  local.set('wyr_activation', JSON.stringify({ votes: 2 }));
  local.set('ph_phc_test_posthog', '{"distinct_id":"x"}');
  assert.ok(local.has('wyr_visitor_id') && local.has('wyr_first_touch'), 'adult page stores them');

  go('/game/kf-2');
  a.syncKidsMode('/game/kf-2');
  for (const k of ['wyr_visitor_id', 'wyr_first_touch', 'wyr_activation', 'ph_phc_test_posthog']) assert.ok(!local.has(k), `${k} removed on a kids route`);

  // PostHog's async shutdown flushing after the first clear rewrites a key: cleared again.
  local.set('ph_phc_test_posthog', '{"late":true}');
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(!local.has('ph_phc_test_posthog'), 'late ph_* write removed while still on the kids route');

  // Back on an adult page the late clear must not run (it would wipe the new adult session's keys).
  go('/categories');
  a.syncKidsMode('/categories');
  a.track('page_view', { path: '/categories' });
  const keep = a.getOrCreateVisitorId().id;
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(local.get('wyr_visitor_id'), keep, 'adult visitor id survives');
});

test('in-app adult -> kids: the router path gates events while window.location still shows the adult page (verifier fail on #85)', async () => {
  go('/categories');
  const a = await load();
  const s = a.ensureSessionInit()!;
  a.track('page_view', { path: '/categories' });
  const adultId = s.visitorId;
  const before = captures().length;
  const clientCalls = calls.length;

  // The user clicks "Kids & Family": the router already reports the kids path (the layout calls
  // setRouterPath while rendering) but window.location has not changed yet.
  a.setRouterPath('/categories/kids-family');
  a.track('page_view', { path: '/categories/kids-family' });
  a.track('session_start', { source: 'internal' });
  assert.equal(captures().length, before, 'nothing captured for the kids route');
  assert.equal(a.ensureSessionInit(), a.getSession(), 'no new session is created');
  assert.notEqual(a.getOrCreateVisitorId().id, adultId, 'kids routes never use the adult id');
  a.syncKidsMode('/categories/kids-family'); // the layout effect, afterwards
  assert.ok(!local.has('wyr_visitor_id'), 'the stored id is removed');
  a.track('page_view', { path: '/categories/kids-family' });
  assert.equal(captures().length, before, 'still nothing captured');
  assert.ok(!calls.slice(clientCalls).some((c) => c.op === 'identify' || c.op === 'capture' && JSON.stringify(c.args).includes('kids-family')), 'no identify, no kids path');
  assert.ok(!local.has('wyr_visitor_id'), 'no new persisted id was created');
});

test('no persistence option is read from the SDK on web: the client is created with memory persistence', async () => {
  go('/categories');
  const a = await load();
  a.ensureSessionInit();
  a.track('page_view', { path: '/categories' });
  const init = calls.find((c) => c.op === 'init');
  assert.ok(init, 'a client was created');
  assert.equal((init!.args[1] as any)?.persistence, 'memory');
});

for (const kidsPath of ['/game/kf-1', '/results/kf-1', '/p/kf-1', '/categories/kids-family', '/complete/kids-family', '/unlock/kids-family', '/would-you-rather-questions-for-kids']) {
  test(`kids -> adult with stale browser URL: session subscribers never send kids attribution (${kidsPath})`, () => {
    go(kidsPath, '?utm_source=kids-source&utm_medium=email&utm_campaign=kids-campaign&link_id=kids-link&gen=7', 'https://www.google.com/');
    analytics.syncKidsMode(kidsPath);
    assert.equal(analytics.ensureSessionInit(), null);

    // Exercise the provider's subscriber flow, including spreading attribution into session_start.
    analytics.subscribeSession((s) => {
      if (!s) return;
      analytics.track('session_start', {
        ...s.attribution,
        source: s.linkId ? 'shared_link' : s.attribution.channel,
        link_id: s.linkId ?? undefined,
        visitor_id: s.visitorId,
      });
      if (s.linkId) analytics.track('shared_link_opened', { link_id: s.linkId, generation: s.generation });
    });

    // Render advances first; window.location is deliberately left on the kids URL.
    analytics.setRouterPath('/settings');
    analytics.syncKidsMode('/settings');
    analytics.track('page_view', { path: '/settings' });
    const s = analytics.getSession()!;
    assert.deepEqual(s.attribution, { channel: 'internal', landing_path: '/settings' });
    assert.equal(s.linkId, null);
    assert.equal(s.generation, 0);
    assert.equal(captures().filter((c) => c.args[0] === 'session_start').length, 1);
    assert.ok(!captures().some((c) => c.args[0] === 'shared_link_opened'));
    assert.ok(local.has('wyr_visitor_id'), 'adult session has a new persistent identity');
    assert.ok(!local.has('wyr_first_touch'), 'kids visit is not stored as first touch');
    assert.ok(!/kf-1|kids-|kids-family/.test(JSON.stringify([s, ...calls, ...local.values()])), 'no kids URL or campaign/link data in session, SDK calls or storage');

    // Browser catches up: the clean session remains stable and is not announced twice.
    go('/settings');
    analytics.track('page_view', { path: '/settings' });
    assert.equal(analytics.getSession(), s);
    assert.equal(captures().filter((c) => c.args[0] === 'session_start').length, 1);
  });
}

test('matching adult router/browser paths retain their own campaign and share parameters', () => {
  go('/game/hl-1', '?utm_source=adult-source&utm_medium=email&utm_campaign=adult-campaign&link_id=adult-link&gen=2');
  analytics.setRouterPath('/game/hl-1');
  const s = analytics.ensureSessionInit()!;
  assert.equal(s.attribution.landing_path, '/game/hl-1');
  assert.equal(s.attribution.utm_campaign, 'adult-campaign');
  assert.equal(s.attribution.channel, 'shared_link');
  assert.equal(s.linkId, 'adult-link');
  assert.equal(s.generation, 2);
});

test('reverse navigation: the router has left a kids route but window.location still shows the kids URL (Vercel Security Review on #85, a776c7d)', async () => {
  // A kids landing with a campaign, a referrer and a share link in the URL.
  go('/game/kf-1', '?utm_campaign=kidscampaign&utm_source=kidsnews&link_id=kidslink&gen=3', 'https://www.google.com/');
  const a = await load();
  assert.equal(a.ensureSessionInit(), null);
  a.syncKidsMode('/game/kf-1');
  // AnalyticsProvider's subscriber, as in contexts/AnalyticsContext.tsx.
  a.subscribeSession((s) => {
    if (!s) return;
    a.track('session_start', {
      ...s.attribution,
      source: s.linkId ? 'shared_link' : s.attribution.channel,
      link_id: s.linkId ?? undefined,
      visitor_id: s.visitorId,
    });
  });

  // Kids -> Settings in-app: the router path advances, the browser URL has not caught up.
  a.syncKidsMode('/settings');
  a.track('page_view', { path: '/settings' });
  const s = a.getSession();
  assert.ok(s, 'an allowed route gets a session');

  const sent = JSON.stringify([s!.attribution, s!.linkId, ...calls.map((c) => c.args)]);
  for (const bad of ['kf-', 'kids', 'kidscampaign', 'kidsnews', 'kidslink']) {
    assert.ok(!sent.includes(bad), `"${bad}" must not reach PostHog or the session: ${sent}`);
  }
  assert.equal(s!.linkId, null, 'no kids link id');
  assert.ok(!('utm_campaign' in s!.attribution) && !('utm_source' in s!.attribution) && !('referrer' in s!.attribution));
  assert.ok(!local.has('wyr_first_touch') || !local.get('wyr_first_touch')!.includes('kids'), 'no kids first touch persisted');
});

test('the PostHog client is created with GeoIP disabled and an $ip strip (the policy says we store no IP)', async () => {
  go('/categories');
  const a = await load();
  a.ensureSessionInit();
  a.track('page_view', { path: '/categories' });
  const opts = calls.find((c) => c.op === 'init')!.args[1] as any;
  assert.equal(opts.disableGeoip, true);
  assert.equal(typeof opts.before_send, 'function');
  const out = opts.before_send({ event: 'page_view', properties: { $ip: '198.51.100.7', path: '/categories' } });
  assert.ok(!('$ip' in out.properties), 'no $ip survives before_send');
});
