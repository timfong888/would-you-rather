import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const PARSE_SCRIPT = '.github/scripts/agent-run-parse.mjs';
const CHECK_SCRIPT = '.github/scripts/agent-run-check.mjs';

function runScript(script: string, env: Record<string, string>): Record<string, string> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'agent-run-'));
  const outputFile = join(tmpDir, 'output');
  const result = spawnSync('node', [script], {
    env: { ...process.env, ...env, GITHUB_OUTPUT: outputFile },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`Script failed (exit ${result.status}): ${result.stderr}`);
  }
  const content = readFileSync(outputFile, 'utf8');
  return Object.fromEntries(
    content.trim().split('\n').filter(Boolean).map(line => {
      const eq = line.indexOf('=');
      return [line.slice(0, eq), line.slice(eq + 1)];
    }),
  );
}

// --- Parser tests (via real agent-run-parse.mjs) ---

test('parse: simple /run workflow-name', () => {
  const out = runScript(PARSE_SCRIPT, { COMMENT_BODY: '/run apple-ready' });
  assert.equal(out.workflow, 'apple-ready');
  assert.deepEqual(JSON.parse(out.inputs_json), {});
});

test('parse: /run with one key=value input', () => {
  const out = runScript(PARSE_SCRIPT, { COMMENT_BODY: '/run apple-ready app_id=6836653723' });
  assert.equal(out.workflow, 'apple-ready');
  assert.deepEqual(JSON.parse(out.inputs_json), { app_id: '6836653723' });
});

test('parse: /run with multiple inputs', () => {
  const out = runScript(PARSE_SCRIPT, {
    COMMENT_BODY: '/run apple-version action=set-build build_id=24 apply=true',
  });
  assert.equal(out.workflow, 'apple-version');
  assert.deepEqual(JSON.parse(out.inputs_json), { action: 'set-build', build_id: '24', apply: 'true' });
});

test('parse: /run with sha input', () => {
  const out = runScript(PARSE_SCRIPT, {
    COMMENT_BODY: '/run wyr-ios-testflight wyr_sha=abc1234567890123456789012345678901234567890',
  });
  assert.equal(out.workflow, 'wyr-ios-testflight');
  assert.equal(JSON.parse(out.inputs_json).wyr_sha, 'abc1234567890123456789012345678901234567890');
});

test('parse: not a /run command returns empty workflow', () => {
  const out = runScript(PARSE_SCRIPT, { COMMENT_BODY: 'just a regular comment' });
  assert.equal(out.workflow, '');
  assert.deepEqual(JSON.parse(out.inputs_json), {});
});

test('parse: /run with only whitespace after is empty', () => {
  const out = runScript(PARSE_SCRIPT, { COMMENT_BODY: '/run   ' });
  assert.equal(out.workflow, '');
});

test('parse: /run with quoted value', () => {
  const out = runScript(PARSE_SCRIPT, { COMMENT_BODY: '/run apple-metadata apply="true"' });
  assert.equal(out.workflow, 'apple-metadata');
  assert.equal(JSON.parse(out.inputs_json).apply, 'true');
});

// --- Check/allowlist tests (via real agent-run-check.mjs) ---

test('check: allowlisted workflow returns valid=true with correct gate', () => {
  const out = runScript(CHECK_SCRIPT, { WORKFLOW_NAME: 'apple-ready' });
  assert.equal(out.valid, 'true');
  assert.equal(out.gate, 'reversible');
  assert.ok(out.workflow_file, 'workflow_file should be set');
});

test('check: apple-iap-create is one-way', () => {
  const out = runScript(CHECK_SCRIPT, { WORKFLOW_NAME: 'apple-iap-create' });
  assert.equal(out.valid, 'true');
  assert.equal(out.gate, 'one-way');
});

test('check: unlisted workflows are rejected', () => {
  for (const name of ['submit', 'apple-submit', 'unknown-workflow']) {
    const out = runScript(CHECK_SCRIPT, { WORKFLOW_NAME: name });
    assert.equal(out.valid, 'false', `'${name}' should be rejected`);
  }
});

test('check: empty workflow name returns valid=false', () => {
  const out = runScript(CHECK_SCRIPT, { WORKFLOW_NAME: '' });
  assert.equal(out.valid, 'false');
});

test('check: prototype-polluting names are rejected (constructor, __proto__)', () => {
  for (const name of ['constructor', '__proto__']) {
    const out = runScript(CHECK_SCRIPT, { WORKFLOW_NAME: name });
    assert.equal(out.valid, 'false', `'${name}' must not pass the allowlist`);
  }
});

// --- Allowlist structure tests (schema assertions — direct JSON read is correct here) ---

const ALLOWLIST_PATH = '.github/agent-run-allowlist.json';

type AllowlistEntry = { file: string; gate: string; description: string };
type Allowlist = { version: number; workflows: Record<string, AllowlistEntry> };

const allowlist: Allowlist = JSON.parse(readFileSync(ALLOWLIST_PATH, 'utf8'));

test('allowlist: file is valid JSON with version and workflows keys', () => {
  assert.equal(typeof allowlist.version, 'number');
  assert.equal(typeof allowlist.workflows, 'object');
});

test('allowlist: every entry has file, gate, and description fields', () => {
  for (const [name, entry] of Object.entries(allowlist.workflows)) {
    assert.ok(entry.file, `${name}: missing file`);
    assert.ok(entry.gate, `${name}: missing gate`);
    assert.ok(entry.description, `${name}: missing description`);
  }
});

test('allowlist: gate values are only reversible or one-way', () => {
  const valid = new Set(['reversible', 'one-way']);
  for (const [name, entry] of Object.entries(allowlist.workflows)) {
    assert.ok(valid.has(entry.gate), `${name}: gate '${entry.gate}' is not reversible or one-way`);
  }
});

test('allowlist: all eight expected workflows are present', () => {
  const expected = [
    'wyr-ios-testflight', 'apple-version', 'apple-screenshots-69',
    'apple-ready', 'apple-iap-create', 'apple-metadata',
    'apple-review-info', 'apple-age-rating',
  ];
  for (const name of expected) {
    assert.ok(allowlist.workflows[name], `'${name}' is missing from allowlist`);
  }
});

test('allowlist: workflow file names match .github/workflows/ filenames', () => {
  const { readdirSync } = require('node:fs') as typeof import('node:fs');
  const existing = new Set(readdirSync('.github/workflows').filter((f: string) => f.endsWith('.yml')));
  for (const [name, entry] of Object.entries(allowlist.workflows)) {
    assert.ok(existing.has(entry.file), `${name}: allowlist file '${entry.file}' not found in .github/workflows/`);
  }
});
