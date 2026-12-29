/**
 * Acceptance tests for issue #531: Watch target architecture and sequencing.
 * https://github.com/timfong888/would-you-rather/issues/531
 *
 * Covers: @bacons/apple-targets wiring, watch-connectivity module, podspecPath
 * (Neville lesson), resolver assertion, and no EAS build triggered by the child target.
 *
 * These tests MUST fail before implementation and pass after.
 *
 * Run: tsx --test tests/unit/watch-target-setup.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Paths relative to project root (where tsx --test is invoked from)
const APP_JSON = 'app.json';
const PKG_JSON = 'package.json';
const WATCH_DIR = 'targets/watch';
const MODULE_DIR = 'modules/watch-connectivity';
const MODULE_CONFIG = join(MODULE_DIR, 'expo-module.config.json');
const PODSPEC = join(MODULE_DIR, 'watch-connectivity.podspec');
const TARGET_CONFIG = join(WATCH_DIR, 'expo-target.config.js');
const VERIFY_SCRIPT = 'scripts/verify-watch.mjs';

// --- AC-531-1: @bacons/apple-targets in package.json ---

test('AC-531-1: @bacons/apple-targets is in package.json dependencies', () => {
  const pkg = JSON.parse(readFileSync(PKG_JSON, 'utf8'));
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  assert.ok(
    '@bacons/apple-targets' in allDeps,
    'package.json must declare @bacons/apple-targets — run: npm install @bacons/apple-targets'
  );
});

test('AC-531-1-negative: package.json without @bacons/apple-targets fails the check', () => {
  const fake = { dependencies: { expo: '~54.0.0' } };
  const allDeps = { ...fake.dependencies };
  assert.equal('@bacons/apple-targets' in allDeps, false, 'stub correctly lacks the dep');
});

// --- AC-531-2: watch-connectivity local module in package.json ---

test('AC-531-2: watch-connectivity local module is declared in package.json with a file: path', () => {
  const pkg = JSON.parse(readFileSync(PKG_JSON, 'utf8'));
  const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
  assert.ok(
    'watch-connectivity' in allDeps,
    'package.json must declare watch-connectivity'
  );
  assert.ok(
    String(allDeps['watch-connectivity']).startsWith('file:'),
    `watch-connectivity must use a file: path, got: ${allDeps['watch-connectivity']}`
  );
});

// --- AC-531-3: @bacons/apple-targets plugin in app.json ---

test('AC-531-3: @bacons/apple-targets plugin is in app.json expo.plugins', () => {
  const appJson = JSON.parse(readFileSync(APP_JSON, 'utf8'));
  const plugins: (string | unknown[])[] = appJson.expo?.plugins ?? [];
  const hasPlugin = plugins.some(
    (p) => p === '@bacons/apple-targets' || (Array.isArray(p) && p[0] === '@bacons/apple-targets')
  );
  assert.ok(hasPlugin, "app.json expo.plugins must include '@bacons/apple-targets'");
});

test('AC-531-3-negative: app.json without the @bacons plugin fails the check', () => {
  const fakePlugins = ['expo-router', 'expo-font'];
  const hasPlugin = fakePlugins.some(
    (p) => p === '@bacons/apple-targets' || (Array.isArray(p) && p[0] === '@bacons/apple-targets')
  );
  assert.equal(hasPlugin, false, 'stub correctly lacks the plugin');
});

// --- AC-531-4: required watch target files exist ---

const REQUIRED_WATCH_FILES = [
  'expo-target.config.js',
  'Info.plist',
  'App.swift',
  'ContentView.swift',
];

for (const file of REQUIRED_WATCH_FILES) {
  test(`AC-531-4: targets/watch/${file} exists`, () => {
    const full = join(WATCH_DIR, file);
    assert.ok(existsSync(full), `${full} not found — the coder must create it`);
  });
}

// --- AC-531-5 (Neville lesson – podspecPath): expo-module.config.json points autolinking at the podspec ---
//
// Without podspecPath in expo-module.config.json, Expo's autolinking scanner does not find the
// podspec when it lives in the package root rather than in a standard subdirectory.
// At runtime requireOptionalNativeModule returns null and the phone bridge is dead.
// Lesson from neville PR #665 (build 212 failure).

test('AC-531-5: modules/watch-connectivity/expo-module.config.json exists', () => {
  assert.ok(
    existsSync(MODULE_CONFIG),
    `${MODULE_CONFIG} not found — create it with ios.podspecPath set`
  );
});

test('AC-531-5: expo-module.config.json ios.podspecPath (or apple.podspecPath) points at watch-connectivity.podspec', () => {
  assert.ok(existsSync(MODULE_CONFIG), `${MODULE_CONFIG} not found`);
  const cfg = JSON.parse(readFileSync(MODULE_CONFIG, 'utf8'));
  const iosCfg = cfg.apple ?? cfg.ios ?? {};
  assert.ok(
    'podspecPath' in iosCfg,
    'expo-module.config.json must have ios.podspecPath (or apple.podspecPath) — without it Expo autolinking misses this module'
  );
  assert.equal(
    iosCfg.podspecPath,
    'watch-connectivity.podspec',
    `podspecPath must be 'watch-connectivity.podspec', got: ${iosCfg.podspecPath}`
  );
});

test('AC-531-5-negative: expo-module.config.json without podspecPath fails the check', () => {
  const fakeCfg = { platforms: ['ios'], ios: { modules: ['WatchConnectivityModule'] } };
  const iosCfg = fakeCfg.apple ?? fakeCfg.ios ?? {};
  assert.equal('podspecPath' in iosCfg, false, 'stub correctly lacks podspecPath');
});

test('AC-531-5: modules/watch-connectivity/watch-connectivity.podspec exists (required for autolinking)', () => {
  assert.ok(
    existsSync(PODSPEC),
    `${PODSPEC} not found — autolinking resolves this path from expo-module.config.json`
  );
});

// --- AC-531-6 (Neville lesson – resolver assertion): verify script exists and checks autolinking ---
//
// A resolver assertion verifies that expo-modules-autolinking resolve lists watch-connectivity
// before shipping, catching the "compiles but never registers" failure class.

test('AC-531-6: scripts/verify-watch.mjs exists', () => {
  assert.ok(
    existsSync(VERIFY_SCRIPT),
    `${VERIFY_SCRIPT} not found — create a verify script that checks autolinking resolution`
  );
});

test('AC-531-6: scripts/verify-watch.mjs contains an autolinking/resolver assertion', () => {
  assert.ok(existsSync(VERIFY_SCRIPT), `${VERIFY_SCRIPT} not found`);
  const src = readFileSync(VERIFY_SCRIPT, 'utf8');
  assert.ok(
    src.includes('autolinking') || src.includes('resolver') || src.includes('expo-modules-autolinking'),
    'scripts/verify-watch.mjs must include a check that expo-modules-autolinking resolve lists watch-connectivity'
  );
});

// --- AC-531-7 (Neville lesson – no EAS build by child): expo-target.config.js must not trigger a build ---
//
// Only the orchestrator session starts EAS builds. If the watch target's config launches
// a build itself, it can fire during local prebuild and bypass the build-gate.

test('AC-531-7: targets/watch/expo-target.config.js does not invoke eas build', () => {
  assert.ok(
    existsSync(TARGET_CONFIG),
    `${TARGET_CONFIG} not found — create it; it must not contain an eas build call`
  );
  const src = readFileSync(TARGET_CONFIG, 'utf8');
  assert.doesNotMatch(
    src,
    /eas[\s_-]+build|execSync.*eas/i,
    'expo-target.config.js must not invoke eas build — only the orchestrator starts builds'
  );
});

test('AC-531-7-negative: a config that calls eas build is caught', () => {
  const wrongImpl = `module.exports = { type: 'watch', postPrebuild: () => execSync('eas build --platform ios') }`;
  assert.match(wrongImpl, /eas[\s_-]+build|execSync.*eas/i, 'stub correctly contains an eas build call — our assertion would catch this');
});
