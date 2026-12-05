import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// --- Parser (mirrors agent-run-parse.mjs for unit testing) ---

function parseRunCommand(body: string): { workflow: string; inputs: Record<string, string> } {
  const match = body.trim().match(/^\/run\s+([^\s]+)(.*)?$/s);
  if (!match) return { workflow: '', inputs: {} };
  const workflow = match[1].trim();
  const rest = (match[2] ?? '').trim();
  const inputs: Record<string, string> = {};
  if (rest) {
    const pairs = rest.match(/([^\s=]+)=("(?:[^"\\]|\\.)*"|[^\s]+)/g) ?? [];
    for (const pair of pairs) {
      const eq = pair.indexOf('=');
      const k = pair.slice(0, eq);
      let v = pair.slice(eq + 1);
      if (v.startsWith('"') && v.endsWith('"')) {
        v = v.slice(1, -1).replace(/\\"/g, '"');
      }
      inputs[k] = v;
    }
  }
  return { workflow, inputs };
}

// --- Parser tests ---

test('parse: simple /run workflow-name', () => {
  const result = parseRunCommand('/run apple-ready');
  assert.equal(result.workflow, 'apple-ready');
  assert.deepEqual(result.inputs, {});
});

test('parse: /run with one key=value input', () => {
  const result = parseRunCommand('/run apple-ready app_id=6836653723');
  assert.equal(result.workflow, 'apple-ready');
  assert.deepEqual(result.inputs, { app_id: '6836653723' });
});

test('parse: /run with multiple inputs', () => {
  const result = parseRunCommand('/run apple-version action=set-build build_id=24 apply=true');
  assert.equal(result.workflow, 'apple-version');
  assert.deepEqual(result.inputs, { action: 'set-build', build_id: '24', apply: 'true' });
});

test('parse: /run with sha input', () => {
  const result = parseRunCommand('/run wyr-ios-testflight wyr_sha=abc1234567890123456789012345678901234567890');
  assert.equal(result.workflow, 'wyr-ios-testflight');
  assert.equal(result.inputs.wyr_sha, 'abc1234567890123456789012345678901234567890');
});

test('parse: not a /run command returns empty workflow', () => {
  const result = parseRunCommand('just a regular comment');
  assert.equal(result.workflow, '');
  assert.deepEqual(result.inputs, {});
});

test('parse: /run with only whitespace after is empty', () => {
  const result = parseRunCommand('/run   ');
  assert.equal(result.workflow, '');
});

test('parse: /run with quoted value', () => {
  const result = parseRunCommand('/run apple-metadata apply="true"');
  assert.equal(result.workflow, 'apple-metadata');
  assert.equal(result.inputs.apply, 'true');
});

// --- Allowlist tests ---

const ALLOWLIST_PATH = '.github/agent-run-allowlist.json';

type AllowlistEntry = { file: string; gate: string; description: string };
type Allowlist = { version: number; workflows: Record<string, AllowlistEntry> };

const allowlist: Allowlist = JSON.parse(readFileSync(ALLOWLIST_PATH, 'utf8'));

test('allowlist: file is valid JSON with version and workflows keys', () => {
  assert.equal(typeof allowlist.version, 'number');
  assert.equal(typeof allowlist.workflows, 'object');
});

test('allowlist: every entry has file and gate fields', () => {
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

test('allowlist: unlisted workflow is rejected (not in allowlist)', () => {
  const unlisted = ['submit', 'apple-submit', 'unknown-workflow', ''];
  for (const name of unlisted) {
    assert.equal(allowlist.workflows[name], undefined, `'${name}' should not be in allowlist`);
  }
});

test('allowlist: apple-iap-create is one-way', () => {
  assert.equal(allowlist.workflows['apple-iap-create']?.gate, 'one-way');
});

test('allowlist: chain workflows are reversible', () => {
  const chain = ['wyr-ios-testflight', 'apple-version', 'apple-ready'];
  for (const name of chain) {
    assert.equal(allowlist.workflows[name]?.gate, 'reversible', `${name} should be reversible`);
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
