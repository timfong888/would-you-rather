#!/usr/bin/env node
/**
 * Preflight: verify every Maestro `visible` assertion text exists in app source.
 *
 * Reads every YAML in .maestro/screenshots/, extracts visible assertion strings,
 * strips regex metacharacters, and greps the app source for each one.
 *
 * Exit 0 — all assertions grounded in source.
 * Exit 1 — one or more assertions have no match in source; prints flow + text.
 *
 * Runs in < 1 minute (pure JS + filesystem reads, no simulator).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('.');

// Directories and files to search for assertion text
const CONTENT_GLOBS = [
  'constants/questions.ts',
  'constants/matchLines.json',
  'lib/results.js',
  'lib/matchShare.ts',
  'lib/recipient.ts',
  'lib/shareInvite.ts',
];
const CONTENT_DIRS = [
  'app',
  'components',
];

/** Recursively collect .ts, .tsx, .js, .json files */
function collectFiles(dir) {
  const results = [];
  const full = path.join(ROOT, dir);
  if (!statSync(full).isDirectory()) return results;
  for (const entry of readdirSync(full, { withFileTypes: true })) {
    const ep = path.join(full, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'build') continue;
      results.push(...collectFiles(path.relative(ROOT, ep)));
    } else if (/\.(ts|tsx|js|json)$/.test(entry.name)) {
      results.push(ep);
    }
  }
  return results;
}

// Build the corpus: all content file bodies concatenated
const corpus = [];
for (const rel of CONTENT_GLOBS) {
  const full = path.join(ROOT, rel);
  try { corpus.push(readFileSync(full, 'utf8')); } catch { /* ignore missing */ }
}
for (const dir of CONTENT_DIRS) {
  for (const f of collectFiles(dir)) {
    try { corpus.push(readFileSync(f, 'utf8')); } catch { /* ignore */ }
  }
}
const allContent = corpus.join('\n');

/** Strip Maestro regex metacharacters to get searchable plain-text substring. */
function plaintext(raw) {
  return raw
    .replace(/\.\*/g, '')     // remove .*
    .replace(/\.\+/g, '')     // remove .+
    .replace(/\./g, '')       // remove lone dots used as wildcards
    .trim();
}

/** True when any alternative from a `|`-separated assertion is found in source. */
function foundInSource(assertionText) {
  const alternatives = assertionText.split('|').map((s) => s.trim());
  for (const alt of alternatives) {
    const needle = plaintext(alt);
    if (!needle) continue;
    // Case-insensitive search to handle .toUpperCase() transforms in components
    if (allContent.toLowerCase().includes(needle.toLowerCase())) return true;
  }
  return false;
}

/** Extract `visible:` values from a YAML string. */
function extractVisible(yaml) {
  const results = [];
  // Match: visible: "some text" or visible: some text (with or without quotes)
  const re = /visible:\s*["']?(.+?)["']?\s*$/gm;
  let m;
  while ((m = re.exec(yaml)) !== null) {
    const text = m[1].replace(/^["']|["']$/g, '').trim();
    if (text) results.push(text);
  }
  return results;
}

const flowDir = path.join(ROOT, '.maestro/screenshots');
const flows = readdirSync(flowDir).filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'));

let failures = 0;

for (const flowFile of flows.sort()) {
  const yaml = readFileSync(path.join(flowDir, flowFile), 'utf8');
  const assertions = extractVisible(yaml);
  for (const text of assertions) {
    if (!foundInSource(text)) {
      console.error(`FAIL  ${flowFile}: assertion not found in source: "${text}"`);
      failures++;
    } else {
      console.log(`OK    ${flowFile}: "${text}"`);
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} assertion(s) have no matching text in app source.`);
  console.error('Fix the flow files or update app content, then re-run this check.');
  process.exit(1);
}

console.log('\nAll Maestro assertion texts are grounded in app source. ✓');
