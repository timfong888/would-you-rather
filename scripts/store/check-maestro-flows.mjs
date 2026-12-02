#!/usr/bin/env node
/**
 * Preflight: validates every visible/tapOn assertion in .maestro/screenshots/*.yaml
 * against the app source corpus. Runs in <1 min before the simulator build so
 * stale assertions fail fast rather than wasting a 60-min macOS runner.
 *
 * Usage:  node scripts/store/check-maestro-flows.mjs
 * Env:    MAESTRO_SCREENSHOTS_DIR — override flow directory (used by tests)
 * Exit:   0 = all assertions found in corpus, 1 = any missing.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const FLOWS_DIR =
  process.env.MAESTRO_SCREENSHOTS_DIR ?? join(ROOT, '.maestro', 'screenshots');

// Source files whose rendered text Maestro flows are allowed to assert.
const CORPUS_PATHS = [
  'constants/questions.ts',       // question option text, category labels
  'constants/matchLines.json',    // "You matched…", "New question" lines
  'lib/results.js',               // INVITE_TITLE = 'New question'
  'app/game/[id].tsx',            // 'CONFIRM PREFERENCE', 'WOULD YOU RATHER'
  'app/categories/index.tsx',     // category labels (toUpperCase in render)
  'app/kids/index.tsx',           // 'Pick a topic for the age you are playing with.'
  'app/unlock/[id].tsx',          // 'MORE DILEMMAS'
  'app/index.tsx',                // 'Would You Rather?'
  'components/ModeSwitch.tsx',    // 'With kids'
];

const corpus = CORPUS_PATHS
  .map(p => { try { return readFileSync(join(ROOT, p), 'utf8'); } catch { return ''; } })
  .join('\n');

/** Pull every visible:/tapOn: string out of a Maestro YAML. */
function extractAssertions(yaml) {
  const out = [];
  for (const re of [/visible:\s+"([^"]+)"/g, /tapOn:\s+"([^"]+)"/g]) {
    let m;
    while ((m = re.exec(yaml)) !== null) out.push(m[1]);
  }
  return [...new Set(out)]; // deduplicate
}

/**
 * True if the assertion text appears in the corpus.
 * Handles:
 *   pipe alternatives  "THE HIGH LIFE|High Life"  → split on | and check each
 *   trailing .*        "Have a private yacht.*"   → strip .* before searching
 */
function existsInCorpus(text) {
  for (const alt of text.split('|')) {
    const plain = alt.replace(/\.\*$/, '').replace(/\\\./g, '.').trim();
    if (plain.length > 0 && corpus.includes(plain)) return true;
  }
  return false;
}

const files = readdirSync(FLOWS_DIR).filter(f => f.endsWith('.yaml')).sort();
let failures = 0;

for (const file of files) {
  const yaml = readFileSync(join(FLOWS_DIR, file), 'utf8');
  for (const text of extractAssertions(yaml)) {
    const ok = existsInCorpus(text);
    if (ok) {
      const preview = text.length > 60 ? `${text.slice(0, 57)}…` : text;
      console.log(`OK   ${file}: "${preview}"`);
    } else {
      console.error(`FAIL ${file}: assertion not found in app source: "${text}"`);
      failures++;
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed — update the flow(s) or the app source.`);
  process.exit(1);
}
console.log('\nAll Maestro assertions match app content.');
