/**
 * Verifies every Maestro `visible` assertion text in .maestro/screenshots/
 * has a corresponding string in the app source.
 *
 * Tests:
 *  1. extractVisible — parses YAML assertion lines correctly.
 *  2. foundInSource — detects matching text in the app corpus.
 *  3. Each flow in .maestro/screenshots/*.yaml — all assertions grounded in source.
 *  4. Stale assertion demo — a deliberately wrong text fails the check.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

// ---------------------------------------------------------------------------
// Helpers duplicated from check-maestro-flows.mjs (kept minimal so the test
// has no runtime dependency on the script file itself).
// ---------------------------------------------------------------------------

function collectFiles(root: string, dir: string): string[] {
  const results: string[] = [];
  const full = path.join(root, dir);
  try { if (!statSync(full).isDirectory()) return results; } catch { return results; }
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const ep = path.join(full, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', '.git', 'build'].includes(entry.name)) continue;
      results.push(...collectFiles(root, path.relative(root, ep)));
    } else if (/\.(ts|tsx|js|json)$/.test(entry.name)) {
      results.push(ep);
    }
  }
  return results;
}

const ROOT = path.resolve('.');

function buildCorpus(): string {
  const parts: string[] = [];
  const roots = [
    'constants/questions.ts',
    'constants/matchLines.json',
    'lib/results.js',
    'lib/matchShare.ts',
    'lib/recipient.ts',
    'lib/shareInvite.ts',
  ];
  for (const rel of roots) {
    try { parts.push(readFileSync(path.join(ROOT, rel), 'utf8')); } catch { /* missing */ }
  }
  for (const dir of ['app', 'components']) {
    for (const f of collectFiles(ROOT, dir)) {
      try { parts.push(readFileSync(f, 'utf8')); } catch { /* missing */ }
    }
  }
  return parts.join('\n');
}

function plaintext(raw: string): string {
  return raw.replace(/\.\*/g, '').replace(/\.\+/g, '').replace(/\./g, '').trim();
}

function foundInSource(assertionText: string, corpus: string): boolean {
  const alternatives = assertionText.split('|').map((s) => s.trim());
  for (const alt of alternatives) {
    const needle = plaintext(alt);
    if (!needle) continue;
    if (corpus.toLowerCase().includes(needle.toLowerCase())) return true;
  }
  return false;
}

function extractVisible(yaml: string): string[] {
  const results: string[] = [];
  const re = /visible:\s*["']?(.+?)["']?\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(yaml)) !== null) {
    const text = m[1].replace(/^["']|["']$/g, '').trim();
    if (text) results.push(text);
  }
  return results;
}

// Build corpus once
const corpus = buildCorpus();

// ---------------------------------------------------------------------------
// Unit tests for helpers
// ---------------------------------------------------------------------------

describe('extractVisible', () => {
  test('extracts quoted assertions', () => {
    const yaml = `
- extendedWaitUntil:
    visible: "Have a private yacht.*"
    timeout: 30000
`;
    assert.deepEqual(extractVisible(yaml), ['Have a private yacht.*']);
  });

  test('extracts alternation assertions', () => {
    const yaml = `
- extendedWaitUntil:
    visible: "THE HIGH LIFE|High Life|high life"
    timeout: 30000
`;
    assert.deepEqual(extractVisible(yaml), ['THE HIGH LIFE|High Life|high life']);
  });

  test('extracts multiple assertions from one file', () => {
    const yaml = `
- extendedWaitUntil:
    visible: "Would You Rather?"
    timeout: 90000
- extendedWaitUntil:
    visible: "CONFIRM PREFERENCE"
    timeout: 10000
`;
    assert.deepEqual(extractVisible(yaml), ['Would You Rather?', 'CONFIRM PREFERENCE']);
  });
});

describe('foundInSource', () => {
  test('finds text that exists in app source', () => {
    // "Have a private yacht with a full crew" is in constants/questions.ts
    assert.ok(foundInSource('Have a private yacht.*', corpus));
  });

  test('finds alternation when at least one alternative exists', () => {
    // "The High Life" (toUpperCase → THE HIGH LIFE) is in constants/questions.ts
    assert.ok(foundInSource('THE HIGH LIFE|High Life|high life', corpus));
  });

  test('finds match screen text from matchLines.json', () => {
    // "You matched the person who sent this" is in matchLines.json
    assert.ok(foundInSource('You matched.*', corpus));
  });

  test('returns false for text that does not exist anywhere', () => {
    assert.ok(!foundInSource('xyzzy_this_text_cannot_possibly_exist_anywhere_12345', corpus));
  });

  // CHECK: stale assertion demo — deliberately wrong text fails
  test('stale assertion: "Have a private submarine.*" is not in source', () => {
    assert.ok(
      !foundInSource('Have a private submarine.*', corpus),
      'Expected "Have a private submarine" to NOT be found in source (stale text demo)',
    );
  });
});

// ---------------------------------------------------------------------------
// Integration: every flow in .maestro/screenshots/ passes the check
// ---------------------------------------------------------------------------

describe('.maestro/screenshots/ — all assertion texts grounded in source', () => {
  const flowDir = path.join(ROOT, '.maestro/screenshots');
  let flows: string[] = [];
  try {
    flows = readdirSync(flowDir).filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'));
  } catch {
    test('flow directory not found — skipped', () => {
      assert.ok(true);
    });
  }

  for (const flowFile of flows.sort()) {
    test(`${flowFile} — all assertions found in source`, () => {
      const yaml = readFileSync(path.join(flowDir, flowFile), 'utf8');
      const assertions = extractVisible(yaml);
      const missing: string[] = [];
      for (const text of assertions) {
        if (!foundInSource(text, corpus)) missing.push(text);
      }
      assert.deepEqual(
        missing,
        [],
        `${flowFile} has assertions not found in source: ${missing.map((t) => `"${t}"`).join(', ')}`,
      );
    });
  }
});
