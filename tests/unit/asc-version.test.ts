import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
// @ts-ignore ESM import
import { EDITABLE_STATES, readVersions, findEditableVersion, setBuild, lookupBuildId } from '../../scripts/asc-version.mjs';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

// --- EDITABLE_STATES contract ---

test('EDITABLE_STATES: includes PREPARE_FOR_SUBMISSION', () => {
  assert.ok(EDITABLE_STATES.includes('PREPARE_FOR_SUBMISSION'));
});

test('EDITABLE_STATES: does not include IN_REVIEW or READY_FOR_SALE', () => {
  assert.ok(!EDITABLE_STATES.includes('IN_REVIEW'));
  assert.ok(!EDITABLE_STATES.includes('READY_FOR_SALE'));
  assert.ok(!EDITABLE_STATES.includes('PENDING_DEVELOPER_RELEASE'));
});

test('EDITABLE_STATES: does not include WAITING_FOR_REVIEW', () => {
  assert.ok(!EDITABLE_STATES.includes('WAITING_FOR_REVIEW'),
    'WAITING_FOR_REVIEW versions are under active review — build cannot be changed');
});

test('EDITABLE_STATES: does not include DEVELOPER_REMOVED_FROM_SALE', () => {
  assert.ok(!EDITABLE_STATES.includes('DEVELOPER_REMOVED_FROM_SALE'),
    'DEVELOPER_REMOVED_FROM_SALE versions are already released — build cannot be changed');
});

// --- set-build request body ---

test('set-build: PATCH body has correct JSON:API shape', async () => {
  const patchCalls: { method: string; path: string; body: unknown }[] = [];
  const fakeApi = async (method: string, path: string, body?: unknown) => {
    if (method === 'GET' && path.includes('/v1/builds')) {
      return { data: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: false } }] };
    }
    if (method === 'GET' && path.includes('appStoreVersions')) {
      return {
        data: [{
          id: 'ver123',
          attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION', versionString: '1.0', platform: 'IOS' },
        }],
      };
    }
    if (method === 'PATCH') {
      patchCalls.push({ method, path, body });
      return { data: {} };
    }
    return { data: [] };
  };

  await setBuild({ ascApi: fakeApi, appId: '6836653723', buildId: '24', apply: true });
  assert.equal(patchCalls.length, 1, 'exactly one PATCH must be made');
  const [call] = patchCalls;
  assert.match(call.path, /\/v1\/appStoreVersions\/ver123\/relationships\/build/);
  assert.deepEqual(call.body, { data: { type: 'builds', id: 'bld-uuid-24' } });
});

// --- dry run: no API writes ---

test('set-build dry run: no PATCH calls', async () => {
  const patchCalls: string[] = [];
  const fakeApi = async (method: string, path: string) => {
    if (method === 'PATCH') patchCalls.push(path);
    if (method === 'GET' && path.includes('/v1/builds')) {
      return { data: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: false } }] };
    }
    if (method === 'GET' && path.includes('appStoreVersions')) {
      return {
        data: [{
          id: 'ver1',
          attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION', versionString: '1.0', platform: 'IOS' },
        }],
      };
    }
    return { data: [] };
  };
  const result = await setBuild({ ascApi: fakeApi, appId: '6836653723', buildId: '24', apply: false });
  assert.equal(patchCalls.length, 0, 'dry run must not PATCH');
  assert.equal(result.applied, false);
  assert.equal(result.buildId, 'bld-uuid-24', 'dry run must resolve and return the build resource id');
});

// --- idempotent second run ---

test('set-build: idempotent — calling twice with same buildId produces the same PATCH body', async () => {
  const bodies: unknown[] = [];
  const fakeApi = async (method: string, path: string, body?: unknown) => {
    if (method === 'GET' && path.includes('/v1/builds')) {
      return { data: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: false } }] };
    }
    if (method === 'GET' && path.includes('appStoreVersions')) {
      return {
        data: [{
          id: 'ver1',
          attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION', versionString: '1.0', platform: 'IOS' },
        }],
        included: [],
      };
    }
    if (method === 'PATCH') bodies.push(body);
    return { data: {} };
  };
  await setBuild({ ascApi: fakeApi, appId: '6836653723', buildId: '24', apply: true });
  await setBuild({ ascApi: fakeApi, appId: '6836653723', buildId: '24', apply: true });
  assert.equal(bodies.length, 2, 'two calls → two PATCHes');
  assert.deepEqual(bodies[0], bodies[1], 'both calls must have identical bodies');
});

// --- read-back after apply ---

test('set-build apply: read-back is called and returns rows', async () => {
  const fakeApi = async (method: string, path: string, body?: unknown) => {
    if (method === 'GET' && path.includes('/v1/builds')) {
      return { data: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: false } }] };
    }
    if (method === 'GET' && path.includes('include=build')) {
      return {
        data: [{
          id: 'ver1',
          attributes: { versionString: '1.0', appStoreState: 'PREPARE_FOR_SUBMISSION', platform: 'IOS' },
          relationships: { build: { data: { id: 'bld-uuid-24' } } },
        }],
        included: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', iconAssetToken: { width: 1024, height: 1024 } } }],
      };
    }
    if (method === 'GET' && path.includes('appStoreVersions')) {
      return {
        data: [{ id: 'ver1', attributes: { appStoreState: 'PREPARE_FOR_SUBMISSION', versionString: '1.0', platform: 'IOS' } }],
      };
    }
    if (method === 'PATCH') return { data: {} };
    return { data: [] };
  };
  const result = await setBuild({ ascApi: fakeApi, appId: '6836653723', buildId: '24', apply: true });
  assert.ok(result.rows !== null, 'rows must be populated after apply');
  assert.ok(Array.isArray(result.rows));
  const row = (result.rows as any[])[0];
  assert.equal(row.buildId, 'bld-uuid-24');
  assert.equal(row.iconPresent, true);
});

// --- findEditableVersion: rejects non-editable states ---

test('findEditableVersion: throws on IN_REVIEW version', async () => {
  const fakeApi = async () => ({
    data: [{ id: 'v1', attributes: { appStoreState: 'IN_REVIEW', platform: 'IOS', versionString: '1.0' } }],
  });
  await assert.rejects(findEditableVersion(fakeApi, '123'), /No editable iOS version/);
});

test('findEditableVersion: returns version for DEVELOPER_REJECTED', async () => {
  const fakeApi = async () => ({
    data: [{ id: 'v1', attributes: { appStoreState: 'DEVELOPER_REJECTED', platform: 'IOS', versionString: '1.0' } }],
  });
  const ver = await findEditableVersion(fakeApi, '123');
  assert.equal(ver.id, 'v1');
});

// --- lookupBuildId ---

test('lookupBuildId: returns build resource id by build number and marketing version', async () => {
  const fakeApi = async (method: string, path: string) => {
    if (method === 'GET' && path.includes('/v1/builds')) {
      assert.ok(path.includes('filter[app]=6836653723'), 'must filter by app');
      assert.ok(path.includes('filter[version]=24'), 'must filter by version (build number)');
      assert.ok(path.includes('filter[preReleaseVersion.version]=1.0'), 'must filter by marketing version');
      return { data: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: false } }] };
    }
    return { data: [] };
  };
  const id = await lookupBuildId(fakeApi, '6836653723', '24', '1.0');
  assert.equal(id, 'bld-uuid-24');
});

test('lookupBuildId: throws when no build found', async () => {
  const fakeApi = async () => ({ data: [] });
  await assert.rejects(
    lookupBuildId(fakeApi, '6836653723', '99', '1.0'),
    /Expected exactly one build/,
  );
});

test('lookupBuildId: throws when multiple builds match (ambiguous)', async () => {
  const fakeApi = async () => ({
    data: [
      { id: 'bld-a', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: false } },
      { id: 'bld-b', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: false } },
    ],
  });
  await assert.rejects(
    lookupBuildId(fakeApi, '6836653723', '24', '1.0'),
    /Expected exactly one build/,
  );
});

test('lookupBuildId: throws when build is not VALID', async () => {
  const fakeApi = async () => ({
    data: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', processingState: 'PROCESSING', expired: false } }],
  });
  await assert.rejects(
    lookupBuildId(fakeApi, '6836653723', '24', '1.0'),
    /not VALID or is expired/,
  );
});

test('lookupBuildId: throws when build is expired', async () => {
  const fakeApi = async () => ({
    data: [{ id: 'bld-uuid-24', type: 'builds', attributes: { version: '24', processingState: 'VALID', expired: true } }],
  });
  await assert.rejects(
    lookupBuildId(fakeApi, '6836653723', '24', '1.0'),
    /not VALID or is expired/,
  );
});

// --- CLI smoke tests ---

function runCli(args: string[], extraEnv: Record<string, string> = {}) {
  return spawnSync(process.execPath, ['scripts/asc-version.mjs', ...args], {
    env: {
      PATH: process.env.PATH ?? '',
      ASC_KEY_ID: 'K',
      ASC_ISSUER_ID: 'I',
      ASC_PRIVATE_KEY: pem,
      ...extraEnv,
    } as unknown as NodeJS.ProcessEnv,
    encoding: 'utf8',
  });
}

test('CLI: exits non-zero with no args', () => {
  const r = runCli([]);
  assert.notEqual(r.status, 0);
});

test('CLI: exits non-zero when --app is missing', () => {
  const r = runCli(['versions']);
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes('numeric ASC app id') || r.stderr.includes('--app'), `stderr: ${r.stderr}`);
});

test('CLI: exits non-zero when --app is non-numeric', () => {
  const r = runCli(['versions', '--app', 'not-a-number']);
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes('numeric'), `stderr: ${r.stderr}`);
});

test('CLI: exits non-zero for set-build without --build', () => {
  const r = runCli(['set-build', '--app', '6836653723']);
  assert.notEqual(r.status, 0);
  assert.ok(r.stderr.includes('--build') || r.stderr.includes('build'), `stderr: ${r.stderr}`);
});


// --- Security: no submission path ---

test('script: does not reference reviewSubmissions or publish paths', () => {
  const src = readFileSync('scripts/asc-version.mjs', 'utf8');
  assert.ok(!src.includes('reviewSubmissions'), 'must not reference reviewSubmissions');
  assert.ok(!src.includes('/v1/apps/') || !src.includes('submit'), 'must not reference submit');
  assert.ok(!src.includes('pricing') && !src.includes('price'), 'must not touch pricing');
});

// --- Workflow sanity ---

test('apple-version.yml: dry run default, apple-ops env, actor guard, no review submission', () => {
  const wf = readFileSync('.github/workflows/apple-version.yml', 'utf8');
  assert.ok(wf.includes('environment: apple-ops'), 'must use apple-ops environment');
  assert.ok(wf.includes("github.actor == 'timfong888'"), 'must have actor guard');
  assert.ok(wf.includes('default: false'), 'apply must default to false');
  assert.match(wf, /workflow_dispatch:/);
  assert.ok(!wf.includes('reviewSubmissions'), 'must not reference reviewSubmissions');
  assert.ok(!wf.includes('push:') && !wf.includes('pull_request:') && !wf.includes('schedule:'), 'must be manual only');
  assert.ok(wf.includes('secrets.ASC_PRIVATE_KEY'), 'must reference ASC_PRIVATE_KEY');
});

test('apple-version.yml: enforces main branch guard in YAML', () => {
  const wf = readFileSync('.github/workflows/apple-version.yml', 'utf8');
  assert.ok(wf.includes("github.ref == 'refs/heads/main'"),
    'must enforce main branch in YAML, not rely solely on environment branch rule');
});

test('apple-version.yml: inputs passed through env vars, not interpolated into shell', () => {
  const wf = readFileSync('.github/workflows/apple-version.yml', 'utf8');
  assert.ok(wf.includes('APP_ID: ${{ inputs.app_id }}'), 'app_id must be passed as APP_ID env var');
  assert.ok(wf.includes('BUILD_ID: ${{ inputs.build_id }}'), 'build_id must be passed as BUILD_ID env var');
  assert.ok(wf.includes('ACTION: ${{ inputs.action }}'), 'action must be passed as ACTION env var');
  assert.ok(!wf.includes('"${{ inputs.'), 'inputs must not be interpolated directly in shell string assignments');
});

// --- readVersions sparse fieldset ---

test('readVersions: query includes build in fields[appStoreVersions] so relationships.build is returned', async () => {
  const capturedPaths: string[] = [];
  const fakeApi = async (method: string, path: string) => {
    capturedPaths.push(path);
    return { data: [], included: [] };
  };
  await readVersions(fakeApi, '123');
  assert.equal(capturedPaths.length, 1, 'readVersions makes exactly one GET');
  // Without 'build' in fields[appStoreVersions], ASC omits relationships.build
  // causing buildId to always read null even when a build is selected.
  assert.ok(
    /fields\[appStoreVersions\]=[^&]*\bbuild\b/.test(capturedPaths[0]),
    `fields[appStoreVersions] must include 'build'. Got: ${capturedPaths[0]}`,
  );
});
