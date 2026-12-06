// Tests for scripts/testflight-impact.mjs — the shared classifier that decides
// whether a list of changed files requires a TestFlight build.
// Rule: build only when a changed file ships inside the app bundle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore plain .mjs module
import { classify } from '../../scripts/testflight-impact.mjs';

// --- WYR: excluded paths ---

test('docs-only: .md files do not build', () => {
  const r = classify({ files: ['README.md', 'docs/guide.md', 'CHANGELOG.md'] });
  assert.equal(r.build, false);
  assert.equal(r.matched.length, 0);
  assert.match(r.reason, /docs/);
});

test('tests-only: test files do not build', () => {
  const r = classify({ files: ['tests/unit/foo.test.ts', 'src/__tests__/bar.test.tsx'] });
  assert.equal(r.build, false);
  assert.match(r.reason, /tests/);
});

test('listing-only: store/ios never builds', () => {
  const r = classify({ files: ['store/ios/description.txt', 'store/ios/screenshots/en-US/01.png'] });
  assert.equal(r.build, false);
  assert.match(r.reason, /store listing/);
});

test('workflow-only: .github changes do not build', () => {
  const r = classify({ files: ['.github/workflows/unit.yml', '.github/dependabot.yml'] });
  assert.equal(r.build, false);
  assert.match(r.reason, /workflow/);
});

test('scripts-only: scripts/ changes do not build', () => {
  const r = classify({ files: ['scripts/testflight-impact.mjs', 'scripts/wyr-check.mjs'] });
  assert.equal(r.build, false);
  assert.match(r.reason, /scripts/);
});

test('maestro e2e files do not build', () => {
  const r = classify({ files: ['.maestro/flow.yml', '.maestro/helpers/tap.yml'] });
  assert.equal(r.build, false);
});

// --- WYR: package.json special rules ---

test('package.json without dep change does not build', () => {
  const r = classify({ files: ['package.json'], packageJsonDepChange: false });
  assert.equal(r.build, false);
});

test('package.json with dep change builds', () => {
  const r = classify({ files: ['package.json'], packageJsonDepChange: true });
  assert.equal(r.build, true);
  assert.deepEqual(r.matched, ['package.json']);
});

test('package-lock.json always builds (dependency update)', () => {
  const r = classify({ files: ['package-lock.json'] });
  assert.equal(r.build, true);
  assert.deepEqual(r.matched, ['package-lock.json']);
});

// --- WYR: app-bundle paths ---

test('app code builds', () => {
  const r = classify({ files: ['app/index.tsx', 'components/Button.tsx', 'hooks/useAuth.ts'] });
  assert.equal(r.build, true);
  assert.deepEqual(r.matched, ['app/index.tsx', 'components/Button.tsx', 'hooks/useAuth.ts']);
});

test('all WYR config files trigger a build', () => {
  for (const f of ['app.json', 'eas.json', 'babel.config.js', 'metro.config.js']) {
    const r = classify({ files: [f] });
    assert.equal(r.build, true, `${f} should build`);
    assert.deepEqual(r.matched, [f], `${f} matched`);
  }
});

test('assets/ files build', () => {
  const r = classify({ files: ['assets/images/icon.png', 'assets/fonts/Inter.ttf'] });
  assert.equal(r.build, true);
});

test('mixed docs + app code: app code wins (builds)', () => {
  const r = classify({ files: ['README.md', 'app/screens/Home.tsx', 'docs/setup.md'] });
  assert.equal(r.build, true);
  assert.deepEqual(r.matched, ['app/screens/Home.tsx']);
});

// --- Edge cases ---

test('no files: does not build', () => {
  const r = classify({ files: [] });
  assert.equal(r.build, false);
  assert.match(r.reason, /no files/);
});

test('mixed excluded + non-app non-excluded: does not build', () => {
  // e.g. a Vercel config or root-level non-app file
  const r = classify({ files: ['.github/workflows/unit.yml', 'vercel.json'] });
  // vercel.json passes exclusion filter but is not in WYR_INCLUDES
  assert.equal(r.build, false);
});

// --- Neville mode ---

test('neville: server-only files do not build', () => {
  const r = classify({ files: ['server/index.ts', 'api/routes.ts', 'vercel.json'], project: 'neville' });
  assert.equal(r.build, false);
  assert.match(r.reason, /native\//);
});

test('neville: native/ files trigger a build', () => {
  const r = classify({ files: ['native/app/index.tsx', 'native/components/Button.tsx'], project: 'neville' });
  assert.equal(r.build, true);
  assert.deepEqual(r.matched, ['native/app/index.tsx', 'native/components/Button.tsx']);
});

test('neville: docs-only does not build', () => {
  const r = classify({ files: ['README.md', 'native/README.md'], project: 'neville' });
  assert.equal(r.build, false);
});

test('neville: .github workflow changes do not build', () => {
  const r = classify({ files: ['.github/workflows/neville-scheduled.yml'], project: 'neville' });
  assert.equal(r.build, false);
});

test('neville: mixed server + native: native wins (builds)', () => {
  const r = classify({ files: ['server/routes.ts', 'native/app/screen.tsx', 'api/health.ts'], project: 'neville' });
  assert.equal(r.build, true);
  assert.deepEqual(r.matched, ['native/app/screen.tsx']);
});
