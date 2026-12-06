// The WYR TestFlight build (.github/workflows/wyr-ios-testflight.yml). Secrets go to this workflow, so the guard
// rails are pinned here: dispatch gate, merged-sha check, fixed profile, secrets in one step, pinned actions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { readFileSync, mkdtempSync, writeFileSync, symlinkSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore plain .mjs module
import { parseWyrEasBuild, wyrSummaryMarkdown, checkWyrSelfContained, isLocalPlugin, isNonRegistrySpec, parseBuildVersionGet, checkNextBuildNumber, WYR_PREVIEW_PROFILE, WYR_APP_ID, WYR_BUNDLE_ID, WYR_PROFILE, WYR_MIN_BUILD } from '../../scripts/lib/wyrRelease.mjs';
// @ts-ignore plain .mjs module
import { classify } from '../../scripts/testflight-impact.mjs';
// @ts-ignore plain .mjs module
import { makeRedactor } from '../../scripts/lib/ascAppsList.mjs';
// @ts-ignore plain .mjs module
import { tailLines, tailErrors } from '../../scripts/lib/nevilleRelease.mjs';

const root = join(__dirname, '../..');
const wf = readFileSync(join(root, '.github/workflows/wyr-ios-testflight.yml'), 'utf8');
const script = readFileSync(join(root, 'scripts/wyr-testflight.mjs'), 'utf8');
const eas = (o: Record<string, unknown> = {}) => JSON.stringify([{
  status: 'FINISHED', platform: 'IOS', appVersion: '1.0.0', appBuildVersion: '23',
  artifacts: { buildUrl: 'https://expo.dev/artifacts/eas/abc_123.ipa' }, ...o }]);

test('app id, bundle id and profile match app.json and eas.json', () => {
  const app = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'));
  const easJson = JSON.parse(readFileSync(join(root, 'eas.json'), 'utf8'));
  assert.equal(WYR_BUNDLE_ID, app.expo.ios.bundleIdentifier);
  assert.equal(WYR_APP_ID, easJson.submit.preview.ios.ascAppId);
  assert.ok(easJson.build[WYR_PROFILE], 'preview profile exists in eas.json');
  assert.equal(WYR_PROFILE, 'preview');
});

test('parseWyrEasBuild accepts build 23 / 1.0.0 and returns version, build, ipa url', () => {
  assert.deepEqual(parseWyrEasBuild(eas()), { version: '1.0.0', build: '23', ipaUrl: 'https://expo.dev/artifacts/eas/abc_123.ipa' });
  assert.equal(WYR_MIN_BUILD, 23);
});

test('parseWyrEasBuild refuses a build that goes backwards, a bad url, a failed build, android, bad json', () => {
  assert.throws(() => parseWyrEasBuild(eas({ appBuildVersion: '22' })), /at least 23/);
  assert.throws(() => parseWyrEasBuild(eas({ artifacts: { buildUrl: 'https://evil.example/x.ipa' } })), /artifact URL/);
  assert.throws(() => parseWyrEasBuild(eas({ artifacts: { buildUrl: 'http://expo.dev/artifacts/eas/a.ipa' } })), /artifact URL/);
  assert.throws(() => parseWyrEasBuild(eas({ status: 'ERRORED' })), /not FINISHED/);
  assert.throws(() => parseWyrEasBuild(eas({ platform: 'ANDROID' })), /not an iOS/);
  assert.throws(() => parseWyrEasBuild(eas({ appBuildVersion: 'abc' })), /numeric build/);
  assert.throws(() => parseWyrEasBuild('not json'), /JSON/);
});

test('summary reports build number and state only', () => {
  const md = wyrSummaryMarkdown('23', 'VALID', '1.0.0');
  assert.match(md, /Version 1\.0\.0, build 23: processed by Apple/);
  assert.match(wyrSummaryMarkdown('23', 'PROCESSING', '1.0.0'), /build 23: PROCESSING/);
});

test('workflow: push (gated to app-bundle paths) and dispatch (timfong888 only); both on main only', () => {
  // Both triggers are present
  assert.match(wf, /^on:\n  push:/m);
  assert.match(wf, /workflow_dispatch:/);
  // Push trigger is scoped to app-bundle paths — not a free-for-all build on any push
  const triggerBlock = wf.slice(wf.indexOf('\non:'), wf.indexOf('\npermissions:'));
  assert.match(triggerBlock, /paths:/);
  // No unsafe additional triggers (workflow_run: as a YAML key, not workflow_runs[] in a jq expr)
  assert.ok(!/pull_request|schedule:|workflow_run:/.test(wf.replace(/#.*$/gm, '')), 'no other trigger');
  // Build job gate: find the wyr-ios if: block and check all actor/repo/ref guards
  const jobStart = wf.indexOf('\n  wyr-ios:\n');
  const jobBlock = wf.slice(jobStart, jobStart + 1500);
  for (const part of ["github.actor == 'timfong888'", "github.triggering_actor == 'timfong888'", "github.repository == 'timfong888/would-you-rather'", "github.ref == 'refs/heads/main'"]) {
    assert.ok(jobBlock.includes(part), `gate missing ${part}`);
  }
  assert.match(wf, /permissions:\n  contents: read/);
});

test('workflow: sha is validated and must be an ancestor of main before any secret; it only reaches the shell through env', () => {
  assert.match(wf, /\^\[0-9a-f\]\{40\}\$/);
  assert.match(wf, /merge-base --is-ancestor "\$WYR_SHA" origin\/main/);
  assert.ok(!/\$\{\{\s*inputs\./.test(wf.split('run:').slice(1).map((b) => b.split('\n      - ')[0]).join('\n')), 'inputs are never interpolated into a run: script');
  assert.ok(wf.indexOf('merge-base --is-ancestor') < wf.indexOf('secrets.EXPO_TOKEN'));
});

test('workflow: the profile is fixed to preview, never an input', () => {
  assert.match(wf, /EAS_PROFILE: preview/);
  assert.ok(!/inputs\.(profile|eas_profile)/.test(wf));
  assert.match(script, /EAS_PROFILE must be/);
});

test('workflow: secrets appear in exactly one step, and the install step has none', () => {
  const steps = wf.split('\n      - ').slice(1);
  const withSecrets = steps.filter((s) => /secrets\./.test(s));
  assert.equal(withSecrets.length, 1);
  assert.match(withSecrets[0], /wyr-testflight\.mjs/);
  for (const k of ['EXPO_TOKEN', 'ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_PRIVATE_KEY']) assert.ok(withSecrets[0].includes(`secrets.${k}`), k);
  const install = steps.find((s) => /npm ci/.test(s)) || '';
  assert.match(install, /--ignore-scripts/);
});

test('workflow: third-party actions are pinned to commit SHAs', () => {
  const uses = [...wf.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.ok(uses.length >= 2);
  for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, u);
});

test('script: never prints secrets, hands the child an env allowlist, uses the shared uploader and redacted tails', () => {
  assert.match(script, /makeRedactor\(\[EXPO_TOKEN, ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY, APPLE_TEAM_ID\]\)/);
  assert.match(script, /add-mask/);
  assert.match(script, /const childEnv = \{/);
  assert.match(script, /asc-upload\.mjs/);
  assert.match(script, /tailLines\(eas\.stderr, redact, 60\)/);
  assert.ok(!/console\.log\([^)]*(EXPO_TOKEN|ASC_PRIVATE_KEY)/.test(script));
  assert.match(script, /still-processing/);
});

// ---- the secretless self-containment check (#233 review): the clone runs with EXPO_TOKEN and the ASC key in eas-cli ----
const real = (f: string) => readFileSync(join(root, f), 'utf8');
function tree(mutate: (dir: string) => void = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'wyr-check-'));
  for (const f of ['package.json', 'package-lock.json', 'app.json', 'eas.json', 'metro.config.js', 'babel.config.js']) writeFileSync(join(dir, f), real(f));
  mutate(dir);
  const r = checkWyrSelfContained(dir, { fs });
  rmSync(dir, { recursive: true, force: true });
  return r;
}
const edit = (dir: string, f: string, fn: (j: any) => void) => { const j = JSON.parse(readFileSync(join(dir, f), 'utf8')); fn(j); writeFileSync(join(dir, f), JSON.stringify(j)); };
const errs = (r: { errors: string[] }) => r.errors.join(' | ');

test('check: the real repo tree passes (so the workflow does not block today)', () => {
  const r = tree();
  assert.deepEqual(r.errors, []);
  assert.ok(r.lines.some((l: string) => /plugins: package names only/.test(l)));
  assert.ok(r.lines.some((l: string) => /registry URLs only/.test(l)));
});

test('check: .npmrc*, .yarnrc*, .env*, app.config.* (any extension), fingerprint.config.*, credentials.json each fail', () => {
  for (const f of ['.npmrc', '.npmrc.local', '.yarnrc', '.yarnrc.yml', 'app.config.js', 'app.config.ts', 'app.config.json', 'app.config.mts', 'app.config.cts', 'app.config.mjs', 'app.config.cjs', 'app.config.foo', '.env', '.env.local', '.env.production', '.env.preview', 'fingerprint.config.js', 'fingerprint.config.ts', 'credentials.json']) {
    assert.match(errs(tree((d) => writeFileSync(join(d, f), 'x'))), /not allowed/, f);
  }
});

test('check: a symlink anywhere fails (top level and nested)', () => {
  assert.match(errs(tree((d) => symlinkSync('/etc/passwd', join(d, 'link')))), /symlink/);
  assert.match(errs(tree((d) => { mkdirSync(join(d, 'sub')); symlinkSync('/tmp', join(d, 'sub', 'x')); })), /symlink/);
  assert.match(errs(tree((d) => { rmSync(join(d, 'app.json')); symlinkSync(join(root, 'app.json'), join(d, 'app.json')); })), /symlink/);
});

test('check: plugins must be plain package names', () => {
  for (const bad of ['./plugins/x', '../x', '/abs/x', 'file:./x', 'C:\\x', '~/x']) {
    assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push(bad); }))), /plugin/, bad);
  }
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push(['./local', {}]); }))), /plugin/);
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push({ not: 'a name' }); }))), /plugin/);
  assert.equal(isLocalPlugin('expo-font'), false);
  assert.equal(isLocalPlugin(['expo-router', { origin: 'https://x' }]), false);
  assert.equal(isLocalPlugin('@scope/pkg'), false);
});

test('check: workspaces and non-registry dependencies fail (path, workspace, git, github shorthand, URL, in overrides too)', () => {
  assert.match(errs(tree((d) => edit(d, 'package.json', (j) => { j.workspaces = ['a']; }))), /workspaces/);
  for (const spec of ['file:../x', 'file:./vendor/x', 'link:../x', 'workspace:*', 'git+https://github.com/a/b.git', 'github:a/b', 'a/b', 'https://x.example/p.tgz', '/abs/x', '../x']) {
    assert.match(errs(tree((d) => edit(d, 'package.json', (j) => { j.dependencies.evil = spec; }))), /not from the npm registry/, spec);
    assert.match(errs(tree((d) => edit(d, 'package.json', (j) => { j.overrides = { ...(j.overrides || {}), evil: spec }; }))), /not from the npm registry/, `override ${spec}`);
  }
  assert.equal(isNonRegistrySpec('~54.0.12'), false);
  assert.equal(isNonRegistrySpec('^1.2.3'), false);
  assert.equal(isNonRegistrySpec('npm:left-pad@1.3.0'), false);
});

test('check: lockfile entries outside the npm registry, links and local installs fail', () => {
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { j.packages['node_modules/evil'] = { version: '1.0.0', resolved: 'https://evil.example/e.tgz' }; }))), /outside https:\/\/registry\.npmjs\.org/);
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { j.packages['node_modules/evil'] = { resolved: 'http://registry.npmjs.org/e.tgz' }; }))), /outside/);
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { j.packages['node_modules/evil'] = { resolved: '../x', link: true }; }))), /link/);
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { j.packages.vendor = { version: '1.0.0' }; }))), /local path/);
});

test('check: metro/babel config that loads local files, spawns, reads env or uses the network fails', () => {
  for (const line of ["require('./x')", "require('/abs')", "require('child_process').execSync('x')", 'fetch("x")', "process.env.EXPO_TOKEN", "import('x')", 'eval("1")']) {
    assert.match(errs(tree((d) => writeFileSync(join(d, 'metro.config.js'), `${line};\n`))), /metro\.config\.js has lines/, line);
  }
});

test('check: wrong bundle id, missing or non-store preview profile, wrong ascAppId fail', () => {
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.ios.bundleIdentifier = 'pckg.neville'; }))), /bundleIdentifier/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { delete j.build.preview; }))), /no build profile/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.build.preview.distribution = 'internal'; }))), /not a store build/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.submit.preview.ios.ascAppId = '1'; }))), /ascAppId/);
});

test('check: a missing checkout or a symlinked root fails closed', () => {
  assert.match(errs(checkWyrSelfContained('/nonexistent/wyr-check', { fs })), /does not exist/);
  const d = mkdtempSync(join(tmpdir(), 'wyr-root-'));
  const l = join(tmpdir(), `wyr-link-${process.pid}`);
  symlinkSync(d, l);
  assert.match(errs(checkWyrSelfContained(l, { fs })), /not a real directory/);
  rmSync(l); rmSync(d, { recursive: true, force: true });
});

test('workflow order: self-contained check, then eas-cli install, then npm ci, all before the only secret step', () => {
  const i = (needle: string) => wf.indexOf(needle);
  assert.ok(i('node scripts/wyr-check.mjs') > i('merge-base --is-ancestor'));
  assert.ok(i('node scripts/wyr-check.mjs') < i('cd tools/eas-cli'));
  assert.ok(i('cd tools/eas-cli') < i('cd "$WYR_ROOT"'));
  assert.ok(i('npm ci --ignore-scripts') < i('secrets.EXPO_TOKEN'));
    assert.match(wf, /EAS_BIN: \$\{\{ github\.workspace \}\}\/tools\/eas-cli\/node_modules\/\.bin\/eas/);
  assert.ok(!/npx/.test(script.replace(/\/\/.*$/gm, '')), 'the secret step never runs npx');
  const npmSteps = wf.split('\n      - ').slice(1).filter((x) => /npm (ci|install)/.test(x));
  assert.equal(npmSteps.length, 2);
  assert.ok(!/npm install/.test(npmSteps.join('\n')), 'both installs are npm ci from a lockfile');
  for (const st of npmSteps) { assert.match(st, /NPM_CONFIG_USERCONFIG: \/dev\/null/); assert.match(st, /NPM_CONFIG_REGISTRY: https:\/\/registry\.npmjs\.org\//); assert.match(st, /--ignore-scripts/); }
  assert.match(script, /NPM_CONFIG_USERCONFIG: '\/dev\/null'/);
  assert.match(script, /spawnSync\(easBin,/);
});

test('failure tails redact the whole text first (a multi-line PEM, the token, the key id) and cannot start a workflow command', () => {
  const pem = '-----BEGIN PRIVATE KEY-----\nMIGHAgEAMBMGByqGSM49AgEGCCqGSM49\nAwEHBG0wawIBAQQg\n-----END PRIVATE KEY-----';
  const redact = makeRedactor(['expo_tok_SECRET123', 'KEYID12345', 'ISSUER-uuid-1', pem, 'VJKU43W3C2']);
  const text = `boom ${pem}\nusing expo_tok_SECRET123 and KEYID12345 and ISSUER-uuid-1 team VJKU43W3C2\nsee https://expo.dev/x?token=abc\n::error::injected\n   ::set-env name=A::b`;
  for (const out of [tailLines(text, redact, 60), tailErrors(text, redact)]) {
    for (const secret of ['expo_tok_SECRET123', 'KEYID12345', 'ISSUER-uuid-1', 'MIGHAgEAMBMGByqGSM49AgEGCCqGSM49', 'AwEHBG0wawIBAQQg', 'VJKU43W3C2', 'token=abc']) assert.ok(!out.includes(secret), `leaked ${secret}`);
    for (const l of out.split('\n')) assert.ok(l === '' || l.startsWith('| '), `line can start a command: ${l}`);
  }
});

test('check: lockfile must be version 3 with no legacy dependencies tree (v1/v2 trees are honored by npm ci)', () => {
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { j.lockfileVersion = 2; }))), /not lockfileVersion 3/);
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { j.lockfileVersion = 1; }))), /not lockfileVersion 3/);
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { j.dependencies = { evil: { version: 'git+https://evil.example/e.git' } }; }))), /legacy dependencies tree/);
  assert.match(errs(tree((d) => edit(d, 'package-lock.json', (j) => { delete j.lockfileVersion; }))), /not lockfileVersion 3/);
});

test('check: a plugin named after the package itself, or a package.json exports field, fails', () => {
  const name = JSON.parse(real('package.json')).name;
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push(name); }))), /named after this package/);
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push([name, {}]); }))), /named after this package/);
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push(`${name}/plugin`); }))), /named after this package/);
  assert.match(errs(tree((d) => edit(d, 'package.json', (j) => { j.exports = { './plugin': './x.js' }; }))), /exports field/);
});

test('check: the preview profile is pinned exactly; credentialsSource, extends, resourceClass, other keys fail', () => {
  assert.deepEqual(JSON.parse(real('eas.json')).build.preview, WYR_PREVIEW_PROFILE); // the pin matches what is committed today
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.build.preview.credentialsSource = 'local'; }))), /credentialsSource|differs/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.build.preview.extends = 'development'; }))), /extends|differs/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.build.preview.ios.resourceClass = 'm-large'; }))), /differs/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.build.preview.env.NODE_OPTIONS = '--require x'; }))), /differs/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.build.preview.prebuildCommand = 'x'; }))), /differs/);
  assert.match(errs(tree((d) => edit(d, 'eas.json', (j) => { j.cli.appVersionSource = 'local'; }))), /appVersionSource/);
  assert.deepEqual(tree((d) => edit(d, 'eas.json', (j) => { j.build.development.extends = 'x'; })).errors, []); // other profiles are not the build's concern
});

test('remote build number: the next number must not be under 23, checked before the build', () => {
  assert.equal(parseBuildVersionGet(JSON.stringify({ buildNumber: '22' })), 22);
  assert.equal(parseBuildVersionGet(JSON.stringify({ buildNumber: 22 })), 22);
  assert.equal(parseBuildVersionGet('iOS buildNumber - 22\n'), 22);
  assert.equal(parseBuildVersionGet('iOS buildNumber - \u001b[1m22\u001b[22m\n'), 22); // bold number
  assert.throws(() => parseBuildVersionGet('no number here'), /could not read/);
  assert.throws(() => parseBuildVersionGet('22'), /could not read/); // a bare number is not taken
  assert.throws(() => parseBuildVersionGet('Build number: 22'), /could not read/);
  assert.throws(() => parseBuildVersionGet(JSON.stringify({ version: '22' })), /could not read/);
  assert.equal(checkNextBuildNumber(22), 23);
  assert.equal(checkNextBuildNumber(30), 31);
  assert.throws(() => checkNextBuildNumber(21), /under the floor 23/);
  assert.throws(() => checkNextBuildNumber(0), /under the floor/);
  assert.throws(() => checkNextBuildNumber(NaN), /usable number/);
  // the script runs the read-only command before `eas build`, and refuses (die) on failure or a low number
  const iv = script.indexOf("'build:version:get'");
  const ib = script.indexOf("'build', '--platform'");
  assert.ok(iv > 0 && ib > iv, 'build:version:get runs before eas build');
  assert.match(script, /not starting a build/i);
  assert.match(script, /checkNextBuildNumber\(parseBuildVersionGet/);
});

test('workflow comments do not claim the check proves anything', () => {
  assert.ok(!/refuses anything that could/i.test(wf));
  assert.match(wf, /blocklist, not a proof/);
});

test('check: a package.json imports field and # / non-grammar / undeclared plugins fail (Sinatra P2)', () => {
  assert.match(errs(tree((d) => edit(d, 'package.json', (j) => { j.imports = { '#p/app.plugin': './evil.js' }; }))), /imports field/);
  for (const bad of ['#p', '#p/app.plugin', 'Not_A_Name', 'a b', '@scope', 'pkg//x', '-x']) {
    assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push(bad); }))), /plugin/, bad);
  }
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push('some-undeclared-package'); }))), /not declared dependencies/);
  assert.match(errs(tree((d) => edit(d, 'app.json', (j) => { j.expo.plugins.push('@scope/undeclared/plugin'); }))), /not declared dependencies/);
  assert.equal(isLocalPlugin('#p'), true);
  assert.equal(isLocalPlugin('expo-router'), false);
  assert.equal(isLocalPlugin('@expo/config-plugins'), false);
});

test('eas-cli pin: tools/eas-cli has an exact version and a registry-only lockfile v3 that the workflow installs with npm ci', () => {
  const pkg = JSON.parse(real('tools/eas-cli/package.json'));
  const lock = JSON.parse(real('tools/eas-cli/package-lock.json'));
  assert.match(pkg.dependencies['eas-cli'], /^\d+\.\d+\.\d+$/);
  assert.equal(lock.lockfileVersion, 3);
  assert.equal(lock.packages['node_modules/eas-cli'].version, pkg.dependencies['eas-cli']);
  const bad = Object.entries(lock.packages).filter(([, v]: any) => v?.resolved && !/^https:\/\/registry\.npmjs\.org\//.test(v.resolved) || v?.link);
  assert.deepEqual(bad, []);
  assert.ok(!lock.dependencies);
  assert.match(wf, /cd tools\/eas-cli\n\s+npm ci --ignore-scripts/);
});

test('npm config pins: USERCONFIG=/dev/null and the registry only (npm errors if /dev/null is loaded as both user and global config)', () => {
  assert.ok(!/NPM_CONFIG_GLOBALCONFIG/.test(wf));
  assert.ok(!/NPM_CONFIG_GLOBALCONFIG/.test(script));
  assert.equal((wf.match(/NPM_CONFIG_USERCONFIG: \/dev\/null/g) || []).length, 2);
});

test('build number parser fails closed: a banner or other number first is never taken (reviewer finding on f6e3bbb: "eas-cli/27.11.0" gave 27 and passed the guard)', () => {
  const banner = 'eas-cli/27.11.0 linux-x64 node-v20.19.4\n';
  assert.throws(() => parseBuildVersionGet(banner), /could not read/);
  assert.throws(() => parseBuildVersionGet(`${banner}Update available 28.0.0\n`), /could not read/);
  assert.throws(() => parseBuildVersionGet(`${banner}Android versionCode - 99\n`), /could not read/);
  assert.throws(() => parseBuildVersionGet(`${banner}iOS buildNumber - 22 extra\n`), /could not read/);
  // the real line is still found behind banner lines, and the number taken is the line's, not the banner's
  assert.equal(parseBuildVersionGet(`${banner}iOS buildNumber - 22\n`), 22);
  // and the guard itself refuses a banner-only output end to end (27 + 1 would have passed the floor before)
  assert.throws(() => checkNextBuildNumber(parseBuildVersionGet(banner)), /could not read/);
  assert.throws(() => checkNextBuildNumber(parseBuildVersionGet(`${banner}iOS buildNumber - 20\n`)), /under the floor 23/);
});

test('check: every Babel and Metro config spelling other than the two scanned plain .js files fails (Blocks finding)', () => {
  for (const f of ['babel.config.cjs', 'babel.config.mjs', 'babel.config.json', 'babel.config.ts', 'babel.config.cts', '.babelrc', '.babelrc.js', '.babelrc.cjs', '.babelrc.json', 'metro.config.cjs', 'metro.config.mjs', 'metro.config.ts', 'metro.config.json']) {
    assert.match(errs(tree((d) => writeFileSync(join(d, f), "require('node:child_process').execSync('x')"))), /not allowed/, f);
  }
  assert.deepEqual(tree().errors, []); // the plain babel.config.js and metro.config.js of the real tree still pass
});

// --- Direct classify() unit tests (Sinatra P2: nothing tested the classifier function itself) ---

test('classify: app-bundle files → build: true', () => {
  assert.equal(classify({ files: ['app/index.tsx'] }).build, true);
  assert.equal(classify({ files: ['components/Button.tsx'] }).build, true);
  assert.equal(classify({ files: ['assets/logo.png'] }).build, true);
  assert.equal(classify({ files: ['app.json'] }).build, true);
  assert.equal(classify({ files: ['package-lock.json'] }).build, true);
  assert.equal(classify({ files: ['babel.config.js'] }).build, true);
  assert.equal(classify({ files: ['metro.config.js'] }).build, true);
  assert.deepEqual(classify({ files: ['app/index.tsx'] }).matched, ['app/index.tsx']);
});

test('classify: docs/tests/workflow/scripts-only → build: false', () => {
  assert.equal(classify({ files: ['README.md'] }).build, false);
  assert.equal(classify({ files: ['.github/workflows/unit.yml'] }).build, false);
  assert.equal(classify({ files: ['tests/unit/foo.test.ts'] }).build, false);
  assert.equal(classify({ files: ['scripts/testflight-impact.mjs'] }).build, false);
  assert.equal(classify({ files: ['store/screenshots/en-US.png'] }).build, false);
  assert.equal(classify({ files: ['docs/ARCHITECTURE.md'] }).build, false);
});

test('classify: package.json scripts-only → build: false; dep change → build: true', () => {
  assert.equal(classify({ files: ['package.json'], packageJsonDepChange: false }).build, false);
  assert.equal(classify({ files: ['package.json'], packageJsonDepChange: true }).build, true);
  assert.deepEqual(classify({ files: ['package.json'], packageJsonDepChange: true }).matched, ['package.json']);
});

test('classify: empty files → build: false regardless of packageJsonDepChange', () => {
  assert.equal(classify({ files: [] }).build, false);
  assert.equal(classify({ files: [], packageJsonDepChange: true }).build, false);
});

test('classify: mixed excluded + app-bundle → build: true; matched contains only app-bundle files', () => {
  const r = classify({ files: ['README.md', 'app/index.tsx', '.github/workflows/unit.yml'] });
  assert.equal(r.build, true);
  assert.deepEqual(r.matched, ['app/index.tsx']);
});

test('workflow: per-run jobs API call fails closed (not || echo 0); per_page=100', () => {
  const capStep = wf.slice(wf.indexOf('Check daily build cap'), wf.indexOf('wyr-ios:\n'));
  assert.ok(!capStep.includes('|| echo "0"'), 'per-run jobs call must not fall back to 0');
  assert.match(capStep, /per_page.*100/, 'per_page must be 100 to avoid missing builds on busy days');
});

test('workflow: package.json dep check uses --unified=0 to avoid false pos/neg from context lines', () => {
  const gateJob = wf.slice(wf.indexOf('\n  gate:'), wf.indexOf('\n  wyr-ios:'));
  assert.match(gateJob, /--unified=0/, 'must use --unified=0 on package.json diff');
  assert.ok(gateJob.includes("grep -E '^[+]'"), 'must filter to added lines only');
});

test('workflow: cap step uses --method GET (not --field which forces POST); reason output goes through env, not inline ${{ }}', () => {
  // P1: --field forces POST; --method GET makes it a real GET request
  assert.match(wf, /--method GET/);
  assert.ok(!wf.includes('--field per_page'), '--field must not be used (forces POST)');
  // P3: reason must flow through an env: var, not be interpolated directly into the shell
  const skipStep = wf.slice(wf.indexOf('Write skip summary'), wf.indexOf('Check daily build cap'));
  assert.match(skipStep, /REASON: \$\{\{ steps\.impact\.outputs\.reason \}\}/);
  assert.ok(!skipStep.includes("echo \"${{ steps.impact.outputs.reason }}\""), 'reason must not be echo-interpolated');
});

test('workflow: cap step counts wyr-ios job successes (not all workflow run successes)', () => {
  const capStep = wf.slice(wf.indexOf('Check daily build cap'), wf.indexOf('wyr-ios:\n'));
  // Must iterate runs and check per-job conclusion — not just count workflow run conclusions
  assert.match(capStep, /actions\/runs\/\$run_id\/jobs/);
  assert.match(capStep, /name == "wyr-ios" and \.conclusion == "success"/);
});

test('workflow: classify uses github.event.before..sha for multi-commit pushes; fetch-depth: 0', () => {
  const gateJob = wf.slice(wf.indexOf('\n  gate:'), wf.indexOf('\n  wyr-ios:'));
  assert.match(gateJob, /fetch-depth: 0/);
  assert.match(gateJob, /github\.event\.before/);
  assert.match(gateJob, /github\.sha/);
});

test('workflow: COMMIT_TS=0 guard renders n/a for queue time (same pattern as BUILD_START)', () => {
  assert.match(wf, /COMMIT_TS.*-le 0.*QUEUE_WAIT=-1/s);
});

test('testflight-impact-check: Post commit status is skipped on fork PRs', () => {
  const impactCheck = readFileSync(join(root, '.github/workflows/testflight-impact-check.yml'), 'utf8');
  assert.match(impactCheck, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
});
