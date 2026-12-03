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

/**
 * Strip conditional `runFlow:` blocks (those that contain a `when:` child) from a
 * Maestro YAML before assertion extraction. These blocks are optional guards whose
 * text is NOT app corpus — e.g., a step that dismisses an iOS system dialog only
 * when it appears. Any assertion text inside (such as "Open") would otherwise be
 * checked against the app source and incorrectly fail.
 *
 * Algorithm: for each `- runFlow:` line, look ahead within its indented block for
 * a `when:` key. If found, skip the entire `runFlow:` block including `commands:`.
 */
function stripWhenConditions(yaml) {
  const lines = yaml.split('\n');
  const out = [];
  let skipUntilIndent = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // If we're inside a skip zone, continue until indentation returns to the start level.
    if (skipUntilIndent >= 0) {
      const indent = line.trim() === '' ? Infinity : line.match(/^([ \t]*)/)[1].length;
      if (line.trim() === '' || indent > skipUntilIndent) continue;
      skipUntilIndent = -1;
    }
    // Detect `- runFlow:` and look ahead for a `when:` child.
    const runFlowMatch = line.match(/^([ \t]*)-[ \t]+runFlow:\s*$/);
    if (runFlowMatch) {
      const baseIndent = runFlowMatch[1].length;
      let hasWhen = false;
      for (let j = i + 1; j < lines.length; j++) {
        const peek = lines[j];
        if (peek.trim() === '') continue;
        const peekIndent = peek.match(/^([ \t]*)/)[1].length;
        if (peekIndent <= baseIndent) break;        // exited the runFlow block
        if (/^[ \t]+when:\s*$/.test(peek)) { hasWhen = true; break; }
      }
      if (hasWhen) {
        skipUntilIndent = baseIndent; // skip the entire runFlow block
        continue;
      }
    }
    out.push(line);
  }
  return out.join('\n');
}

/** Pull every visible:/tapOn: string out of a Maestro YAML. */
function extractAssertions(yaml) {
  const stripped = stripWhenConditions(yaml);
  const out = [];
  // Handle double-quoted, single-quoted, and unquoted scalar values.
  const patterns = [
    /(?:visible|tapOn):\s+"([^"]+)"/g,                       // "double-quoted"
    /(?:visible|tapOn):\s+'([^']+)'/g,                       // 'single-quoted'
    /^[ \t]*(?:-[ \t]+)?(?:visible|tapOn):[ \t]+([^{\n"'][^\n]*?)(?:[ \t]*#.*)?$/mg, // unquoted scalar (anchored; excludes comments and inline mappings)
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(stripped)) !== null) {
      const v = m[1].trim();
      if (v) out.push(v);
    }
  }
  return [...new Set(out)]; // deduplicate
}

/**
 * Build a set of every quoted string literal found in the corpus source files.
 * Used for exact-match checks (Maestro full-match semantics).
 */
function buildCorpusStringSet() {
  const strings = new Set();
  for (const p of CORPUS_PATHS) {
    let src;
    try { src = readFileSync(join(ROOT, p), 'utf8'); } catch { continue; }
    // Extract double-quoted string contents (single-line only — no cross-line spans)
    for (const m of src.matchAll(/"([^"\\\n]{3,}(?:\\.[^"\\\n]*)*)"/g)) strings.add(m[1]);
    // Extract single-quoted string contents (single-line only)
    for (const m of src.matchAll(/'([^'\\\n]{3,}(?:\\.[^'\\\n]*)*)'/g)) strings.add(m[1]);
  }
  return strings;
}

const corpusStringSet = buildCorpusStringSet();

/**
 * Build separate ID sets for questions and categories from constants/questions.ts.
 * Question objects have `id:` followed by `category:` on the next line.
 * Category objects have `id:` followed by `label:` on the next line.
 * This prevents cross-type matches where a category ID passes a game route check
 * or a question ID passes an unlock/categories route check.
 */
function buildIdSets() {
  let src = '';
  try { src = readFileSync(join(ROOT, 'constants/questions.ts'), 'utf8'); } catch { /* ok */ }
  const questionIds = new Set();
  const categoryIds = new Set();
  for (const m of src.matchAll(/id:\s*['"]([^'"]+)['"]\s*,\s*\n\s*category:/g)) questionIds.add(m[1]);
  for (const m of src.matchAll(/id:\s*['"]([^'"]+)['"]\s*,\s*\n\s*label:/g)) categoryIds.add(m[1]);
  return { questionIds, categoryIds };
}

const idSets = buildIdSets();

/**
 * True if the assertion text will match a string in the corpus under Maestro's
 * full-match regex semantics.
 * Handles:
 *   pipe alternatives      "THE HIGH LIFE|High Life"       → split on | and check each
 *   leading+trailing .*    ".*Have a private yacht.*"      → substring search in corpus
 *   trailing .* only       "Have a private yacht.*"        → prefix match in corpus
 *   exact selector         "Have a private yacht, available…" → must NOT be a truncated
 *                                                              prefix; must appear in corpus
 *
 * Regex metacharacters in the plain text are unescaped before lookup (\? → ?, \. → .).
 */
function existsInCorpus(text) {
  for (const alt of text.split('|')) {
    const hasLeadingWildcard = /^\.\*/.test(alt);
    const hasTrailingWildcard = /\.\*$/.test(alt);
    // Strip leading/trailing .* and unescape common regex metacharacters for corpus lookup.
    const plain = alt
      .replace(/^\.\*/, '')
      .replace(/\.\*$/, '')
      .replace(/\\([.?*+[\](){}^$|\\])/g, '$1')
      .trim();
    if (plain.length === 0) continue;

    if (hasLeadingWildcard || hasTrailingWildcard) {
      if (hasLeadingWildcard) {
        // .*TEXT.* or .*TEXT: Maestro matches the element if it CONTAINS plain.
        if ([...corpusStringSet].some(s => s.includes(plain))) return true;
      } else {
        // TEXT.*: Maestro prefix-matches — element text must START WITH plain.
        if ([...corpusStringSet].some(s => s.startsWith(plain))) return true;
      }
      // Fallback: JSX/computed text not extracted into corpusStringSet.
      if (corpus.includes(plain)) return true;
    } else {
      // Without wildcard: Maestro requires a full match.
      // If plain is an exact corpus literal it is always a valid full-match selector.
      if (corpusStringSet.has(plain)) return true;
      // If any corpus string starts with plain (at any character boundary), the selector
      // is a truncated prefix — Maestro would time out doing a full-match against it.
      const isTruncatedPrefix = [...corpusStringSet].some(
        s => s.startsWith(plain) && s.length > plain.length,
      );
      if (isTruncatedPrefix) continue; // try next pipe alternative
      // Accept if plain appears anywhere in the corpus (handles JSX text nodes and
      // computed values like label.toUpperCase() that are not string literals).
      if (corpus.includes(plain)) return true;
    }
  }
  return false;
}

/** Extract openLink: target URLs from a Maestro YAML. */
function extractOpenLinks(yaml) {
  const out = [];
  // Quoted scalars
  for (const m of yaml.matchAll(/openLink:\s+"([^"]+)"/g)) out.push(m[1]);
  for (const m of yaml.matchAll(/openLink:\s+'([^']+)'/g)) out.push(m[1]);
  // Unquoted scalar — same forms extractAssertions handles; excludes comments and inline mappings
  for (const m of yaml.matchAll(/^[ \t]*(?:-[ \t]+)?openLink:[ \t]+([^\s"'#\n{][^\n]*?)(?:[ \t]*#.*)?$/mg)) {
    const v = m[1].trim();
    if (v) out.push(v);
  }
  // Map form: openLink:\n    link: "value"
  for (const m of yaml.matchAll(/openLink:\s*\n[ \t]+link:\s+"([^"]+)"/g)) out.push(m[1]);
  for (const m of yaml.matchAll(/openLink:\s*\n[ \t]+link:\s+'([^']+)'/g)) out.push(m[1]);
  return [...new Set(out)];
}

/**
 * Validate an openLink URL against known app routes and the question/category catalog.
 * Returns true (OK) or false (failure, already logged).
 *
 * Catches routing bugs like a typo in a question ID ('hl-99' that doesn't exist)
 * or a deep link to a route the app doesn't serve ('gamee/hl-1').
 */
function validateOpenLink(url, file) {
  let parsed;
  let path;
  try {
    parsed = new URL(url);
    path = parsed.pathname;
  } catch {
    console.error(`FAIL ${file}: openLink URL is not parseable: "${url}"`);
    return false;
  }

  // Handle double-slash form: would-you-rather://game/hl-1
  // The WHATWG URL parser treats the first segment as the hostname when only two slashes
  // follow the scheme; fold it back into the path as the route segment.
  let segs;
  if (parsed.hostname && !parsed.hostname.includes('.')) {
    segs = [parsed.hostname, ...path.replace(/^\//, '').split('/')];
  } else {
    segs = path.replace(/^\/+/, '').split('/');
  }
  const route = segs[0] || '';

  const KNOWN_ROUTES = new Set([
    'game', 'categories', 'unlock', 'kids', 'results', 'complete',
    'feed', 'settings', 'p', 'privacy', 'support', 'terms', '',
  ]);
  if (!KNOWN_ROUTES.has(route)) {
    console.error(`FAIL ${file}: openLink uses unknown route "${route}" in "${url}"`);
    return false;
  }

  // game and p (share-link alias via +native-intent.tsx) both require exactly one question ID.
  if (route === 'game' || route === 'p') {
    if (!segs[1]) {
      console.error(`FAIL ${file}: openLink ${route}/ requires a question ID (e.g. ${route}/hl-1) in "${url}"`);
      return false;
    }
    if (segs.length > 2) {
      console.error(`FAIL ${file}: openLink ${route}/${segs[1]} has unexpected extra path segments in "${url}"`);
      return false;
    }
    const qid = segs[1];
    if (!idSets.questionIds.has(qid)) {
      console.error(`FAIL ${file}: openLink ${route}/${qid} — question ID not found in constants/questions.ts`);
      return false;
    }
    console.log(`OK   ${file}: openLink ${route}/${qid} (question ID verified)`);
  }

  if (route === 'unlock' || route === 'categories') {
    // Allow exactly one trailing slash on a real ID (e.g. unlock/high-life/) but reject
    // everything else with 3+ segments, including unlock// whose segs are ['unlock','',''].
    const hasOnlyAllowedTrailingSlash = segs.length === 3 && segs[1] && segs[2] === '';
    if (segs.length > 2 && !hasOnlyAllowedTrailingSlash) {
      console.error(`FAIL ${file}: openLink ${route}/${segs[1]} has unexpected extra path segments in "${url}"`);
      return false;
    }
    if (!segs[1] && route === 'unlock') {
      console.error(`FAIL ${file}: openLink unlock/ requires a category ID in "${url}"`);
      return false;
    }
    if (segs[1]) {
      // A category ID was supplied — validate it.
      const catId = segs[1];
      if (!idSets.categoryIds.has(catId)) {
        console.error(`FAIL ${file}: openLink ${route}/${catId} — category ID not found in constants/questions.ts`);
        return false;
      }
      console.log(`OK   ${file}: openLink ${route}/${catId} (category ID verified)`);
    }
    // categories with no ID is valid (index screen); unlock requires a category ID.
  }

  return true;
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

  for (const url of extractOpenLinks(yaml)) {
    if (!validateOpenLink(url, file)) failures++;
  }
}

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed — update the flow(s) or the app source.`);
  process.exit(1);
}
console.log('\nAll Maestro assertions match app content.');
