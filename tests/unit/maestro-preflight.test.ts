/**
 * Tests for scripts/store/check-maestro-flows.mjs
 *
 * Verifies that the preflight check:
 *   1) passes on the current .maestro/screenshots flows (clean state on main)
 *   2) fails and reports the missing text when a flow asserts a stale string
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadAll } from 'js-yaml';

/** Throws if the file is not valid YAML; use before running the preflight so a bad YAML test fixture fails here, not silently. */
function assertYamlValid(filepath: string): void {
  try {
    [...(loadAll(readFileSync(filepath, 'utf8')) as unknown[])];
  } catch (e: unknown) {
    throw new Error(`YAML parse failure in ${filepath}: ${(e as Error).message}`);
  }
}

const SCRIPT = join(process.cwd(), 'scripts/store/check-maestro-flows.mjs');

test('preflight passes on the current .maestro flows', () => {
  const result = spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8' });
  if (result.status !== 0) {
    console.error('stdout:', result.stdout);
    console.error('stderr:', result.stderr);
  }
  assert.strictEqual(
    result.status,
    0,
    `preflight should pass on clean flows — stderr:\n${result.stderr}`,
  );
});

test('preflight fails and names the missing text when a flow asserts a stale string', () => {
  // Create a temp dir with a single flow that contains a string definitely not in the app
  const tmpDir = mkdtempSync(
    join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'),
  );
  try {
    writeFileSync(
      join(tmpDir, 'stale-flow.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Stale test',
        '---',
        '- extendedWaitUntil:',
        '    visible: "xyzzy_stale_text_not_in_app_42"',
        '    timeout: 1000',
      ].join('\n'),
    );

    const result = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });

    assert.ok(result.status !== 0, 'preflight should exit non-zero on stale assertion');
    const output = result.stdout + result.stderr;
    assert.ok(
      output.includes('xyzzy_stale_text_not_in_app_42'),
      `error output should include the missing text — got:\n${output}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight fails when an assertion is a truncated prefix of a valid corpus string', () => {
  // "Have a private yacht with a full crew" is a prefix of the real optionA text
  // "Have a private yacht with a full crew, available to you for life".
  // Without a trailing .* Maestro requires a full match — this prefix must fail preflight.
  const tmpDir = mkdtempSync(
    join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'),
  );
  try {
    writeFileSync(
      join(tmpDir, 'truncated-prefix.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Truncated prefix test',
        '---',
        '- extendedWaitUntil:',
        '    visible: "Have a private yacht with a full crew"',
        '    timeout: 60000',
      ].join('\n'),
    );

    const result = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });

    assert.ok(
      result.status !== 0,
      `preflight should fail for truncated prefix selector — stdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
    const output = result.stdout + result.stderr;
    assert.ok(
      output.includes('Have a private yacht with a full crew'),
      `error output should name the failing selector — got:\n${output}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight fails when assertion is a word-boundary truncated prefix', () => {
  // "Have a private yacht" ends at a word boundary (space before "with").
  // The old isTruncatedPrefix guard tested /[^'")\s]/ at the split point, so it
  // let space-terminated prefixes through. This case must also fail preflight.
  const tmpDir = mkdtempSync(
    join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'),
  );
  try {
    writeFileSync(
      join(tmpDir, 'word-boundary-prefix.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Word-boundary truncation test',
        '---',
        '- extendedWaitUntil:',
        '    visible: "Have a private yacht"',
        '    timeout: 60000',
      ].join('\n'),
    );

    const result = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });

    assert.ok(
      result.status !== 0,
      `preflight should fail for word-boundary truncated prefix — stdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight does not extract commented-out assertions', () => {
  // A `# visible:` line is a YAML comment — Maestro ignores it.
  // The preflight must not treat it as a live assertion (false failure).
  const tmpDir = mkdtempSync(
    join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'),
  );
  try {
    writeFileSync(
      join(tmpDir, 'commented-assertion.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Commented assertion test',
        '---',
        '# visible: xyzzy_stale_text_not_in_app_42',
        '- extendedWaitUntil:',
        '    visible: "Would You Rather?"',
        '    timeout: 60000',
      ].join('\n'),
    );

    const result = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });

    assert.strictEqual(
      result.status,
      0,
      `preflight should pass when only commented assertion is stale — got:\n${result.stdout}\n${result.stderr}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight does not extract inline flow-mapping selectors as text assertions', () => {
  // `- tapOn: { id: "confirm-button" }` is a Maestro ID-based tap — not a text assertion.
  // The preflight must not extract `{ id: "confirm-button" }` and fail on it.
  const tmpDir = mkdtempSync(
    join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'),
  );
  try {
    writeFileSync(
      join(tmpDir, 'inline-mapping.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Inline mapping test',
        '---',
        '- extendedWaitUntil:',
        '    visible: "Would You Rather?"',
        '    timeout: 60000',
        '- tapOn: { id: "confirm-button" }',
      ].join('\n'),
    );

    const result = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });

    assert.strictEqual(
      result.status,
      0,
      `preflight should pass when flow uses inline mapping tapOn — got:\n${result.stdout}\n${result.stderr}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight passes wildcard selector matching JSX/computed text', () => {
  // "WOULD YOU RATHER.*" matches JSX text in app/game/[id].tsx:496.
  // The wildcard branch must fall back to corpus.includes() for text that is not
  // a string literal in corpusStringSet (it is rendered via JSX, not a quoted const).
  const tmpDir = mkdtempSync(
    join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'),
  );
  try {
    writeFileSync(
      join(tmpDir, 'wildcard-jsx.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Wildcard JSX test',
        '---',
        '- extendedWaitUntil:',
        '    visible: "WOULD YOU RATHER.*"',
        '    timeout: 60000',
      ].join('\n'),
    );

    const result = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });

    assert.strictEqual(
      result.status,
      0,
      `preflight should pass wildcard JSX selector — stdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Route validation: openLink question/category ID checks
// ---------------------------------------------------------------------------

function makeOpenLinkFlow(openLinkUrl: string): { dir: string } {
  const dir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'route-test-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'route-test.yaml'),
    [
      'appId: com.timfong888.wouldyourather',
      'name: Route test',
      '---',
      '- launchApp:',
      '    clearState: true',
      `- openLink: "${openLinkUrl}"`,
    ].join('\n'),
  );
  return { dir };
}

function makeUnquotedOpenLinkFlow(url: string): { dir: string } {
  const dir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'route-test-'));
  writeFileSync(
    join(dir, 'unquoted-link.yaml'),
    [
      'appId: com.timfong888.wouldyourather',
      'name: Unquoted openLink test',
      '---',
      '- launchApp:',
      '    clearState: true',
      `- openLink: ${url}`,
    ].join('\n'),
  );
  return { dir };
}

function makeTapOnFlow(tapSelector: string): { dir: string } {
  const dir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'));
  writeFileSync(
    join(dir, 'tap-test.yaml'),
    [
      'appId: com.timfong888.wouldyourather',
      'name: Tap test',
      '---',
      '- extendedWaitUntil:',
      '    visible: "Would You Rather?"',
      '    timeout: 90000',
      `- tapOn: "${tapSelector}"`,
    ].join('\n'),
  );
  return { dir };
}

test('preflight passes for a valid question ID in openLink', () => {
  const { dir } = makeOpenLinkFlow('would-you-rather:///game/hl-1?cat=high-life&idx=0');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.strictEqual(r.status, 0, `should pass — output:\n${r.stdout}${r.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for a non-existent question ID in openLink', () => {
  const { dir } = makeOpenLinkFlow('would-you-rather:///game/hl-9999?cat=high-life&idx=99');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('hl-9999'),
      `error should name the bad ID — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight passes for a valid category ID in openLink unlock', () => {
  const { dir } = makeOpenLinkFlow('would-you-rather:///unlock/high-life');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.strictEqual(r.status, 0, `should pass — output:\n${r.stdout}${r.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for an unknown route in openLink', () => {
  const { dir } = makeOpenLinkFlow('would-you-rather:///gamee/hl-1');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail for unknown route — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('gamee'),
      `error should name the bad route — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for a category ID used in a game route (cross-type ID)', () => {
  // 'high-life' is a valid category ID but not a question ID — game/high-life must fail
  const { dir } = makeOpenLinkFlow('would-you-rather:///game/high-life');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('high-life'),
      `error should name the bad ID — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for a question ID used in an unlock route (cross-type ID)', () => {
  // 'hl-1' is a valid question ID but not a category ID — unlock/hl-1 must fail
  const { dir } = makeOpenLinkFlow('would-you-rather:///unlock/hl-1');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('hl-1'),
      `error should name the bad ID — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for a malformed (non-URL) openLink value', () => {
  // A bare string like "not a URL" is not parseable — must reject rather than skip
  const { dir } = makeOpenLinkFlow('not a URL');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail for malformed URL — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('not parseable'),
      `error should mention not parseable — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for game route with no question ID', () => {
  // would-you-rather:///game has no ID segment — there is no app/game/index route
  const { dir } = makeOpenLinkFlow('would-you-rather:///game');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('requires a question ID'),
      `error should mention missing ID — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for game route with extra path segments', () => {
  // would-you-rather:///game/hl-1/typo has an unexpected third segment
  const { dir } = makeOpenLinkFlow('would-you-rather:///game/hl-1/typo');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight detects and fails an unquoted openLink with a bad question ID', () => {
  // openLink: would-you-rather:///game/hl-9999 (unquoted) must not be silently skipped
  const { dir } = makeUnquotedOpenLinkFlow('would-you-rather:///game/hl-9999');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail for unquoted bad ID — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('hl-9999'),
      `error should name the bad ID — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight passes for valid p route (share-link alias)', () => {
  // would-you-rather:///p/hl-1 is a valid share link routed via +native-intent.tsx
  const { dir } = makeOpenLinkFlow('would-you-rather:///p/hl-1');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.strictEqual(r.status, 0, `should pass — output:\n${r.stdout}${r.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight passes for double-slash form of a valid game link', () => {
  // would-you-rather://game/hl-1 (two slashes) must be treated the same as ///game/hl-1
  const { dir } = makeOpenLinkFlow('would-you-rather://game/hl-1');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.strictEqual(r.status, 0, `should pass for double-slash form — output:\n${r.stdout}${r.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// iOS merged-label regex: .*TEXT.* form (leading + trailing wildcard)
// ---------------------------------------------------------------------------

test('preflight passes .*TEXT.* selector matching a corpus substring', () => {
  // iOS accessibility merges sibling Text nodes inside a Pressable, e.g.
  // OptionButton renders "A" + "Have a private yacht..." → merged as one element.
  // Flows use ".*Have a private yacht.*" so Maestro substring-matches the merged label.
  // The preflight must accept the .*...* form without false-failing.
  const tmpDir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'));
  try {
    writeFileSync(
      join(tmpDir, 'merged-label.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Merged label test',
        '---',
        '- extendedWaitUntil:',
        "    visible: '.*Have a private yacht with a full crew, available to you for life.*'",
        '    timeout: 60000',
        "- tapOn: '.*Have a private yacht with a full crew, available to you for life.*'",
      ].join('\n'),
    );
    assertYamlValid(join(tmpDir, 'merged-label.yaml'));
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });
    assert.strictEqual(
      r.status,
      0,
      `preflight should pass .*TEXT.* substring selector — stdout:\n${r.stdout}\nstderr:\n${r.stderr}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight passes .*TEXT.* with escaped regex metacharacter (\\?)', () => {
  // "Would You Rather?" contains "?" which is a Java regex quantifier.
  // Flows escape it as \? so Maestro treats it as a literal question mark.
  // The preflight must unescape \? back to ? before the corpus lookup.
  const tmpDir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'));
  try {
    writeFileSync(
      join(tmpDir, 'escaped-metachar.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Escaped metachar test',
        '---',
        '- extendedWaitUntil:',
        "    visible: '.*Would You Rather\\?.*'",
        '    timeout: 90000',
      ].join('\n'),
    );
    assertYamlValid(join(tmpDir, 'escaped-metachar.yaml'));
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });
    assert.strictEqual(
      r.status,
      0,
      `preflight should pass .*Would You Rather\\?.* — stdout:\n${r.stdout}\nstderr:\n${r.stderr}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight passes tapOn with trailing .* (regex tap matches iOS merged text nodes)', () => {
  // iOS accessibility merges sibling Text nodes: "START PLAYING" + "🎲" → "START PLAYING 🎲".
  // Maestro full-match regex requires a trailing .* to match the combined element.
  // The preflight must accept tapOn: ".*START PLAYING.*" without false-failing.
  const tmpDir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'));
  try {
    writeFileSync(
      join(tmpDir, 'regex-tap.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Regex tap test',
        '---',
        '- extendedWaitUntil:',
        "    visible: '.*Would You Rather\\?.*'",
        '    timeout: 90000',
        "- tapOn: '.*START PLAYING.*'",
      ].join('\n'),
    );
    assertYamlValid(join(tmpDir, 'regex-tap.yaml'));
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: tmpDir },
      encoding: 'utf8',
    });
    assert.strictEqual(
      r.status,
      0,
      `preflight should pass tapOn ".*START PLAYING.*" — stdout:\n${r.stdout}\nstderr:\n${r.stderr}`,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('preflight validates and passes a valid unquoted openLink', () => {
  // openLink: would-you-rather:///game/hl-1 (no quotes) must be extracted and validated,
  // not silently skipped. A valid ID must pass, not trigger a false failure.
  const dir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'route-test-'));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, 'unquoted-valid.yaml'),
      [
        'appId: com.timfong888.wouldyourather',
        'name: Unquoted valid openLink test',
        '---',
        '- launchApp:',
        '    clearState: true',
        '- openLink: would-you-rather:///game/hl-1',
      ].join('\n'),
    );
    assertYamlValid(join(dir, 'unquoted-valid.yaml'));
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.strictEqual(r.status, 0, `preflight should pass for unquoted valid openLink — output:\n${r.stdout}${r.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for unlock route with extra path segments', () => {
  // unlock/high-life/typo has an unexpected third segment — no such route in the app
  const { dir } = makeOpenLinkFlow('would-you-rather:///unlock/high-life/typo');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for categories route with extra path segments', () => {
  // categories/high-life/typo has an unexpected third segment — no such route in the app
  const { dir } = makeOpenLinkFlow('would-you-rather:///categories/high-life/typo');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for unlock route with empty category ID and extra path segment', () => {
  // unlock//typo produces segs ['unlock','','typo']; the empty slot must not let the length check be bypassed
  const { dir } = makeOpenLinkFlow('would-you-rather:///unlock//typo');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for categories route with empty category ID and extra path segment', () => {
  // categories//typo produces segs ['categories','','typo']; must fail even with an empty middle slot
  const { dir } = makeOpenLinkFlow('would-you-rather:///categories//typo');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for unlock route with doubled trailing slash (empty ID slot)', () => {
  // unlock// → segs ['unlock','',''] — empty middle slot must not let it bypass the guard
  const { dir } = makeOpenLinkFlow('would-you-rather:///unlock//');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for categories route with doubled trailing slash (empty ID slot)', () => {
  // categories// → segs ['categories','',''] — empty middle slot must not bypass the guard
  const { dir } = makeOpenLinkFlow('would-you-rather:///categories//');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight passes for unlock route with valid ID and trailing slash', () => {
  // unlock/high-life/ is a legitimate trailing-slash form of the same route
  const { dir } = makeOpenLinkFlow('would-you-rather:///unlock/high-life/');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status === 0, `should pass — output:\n${r.stdout}${r.stderr}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for unlock route with doubled trailing slash using two-slash URL form', () => {
  // would-you-rather://unlock// — double-slash URL form; path '//' must not be collapsed by filter(Boolean)
  const { dir } = makeOpenLinkFlow('would-you-rather://unlock//');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for categories route with doubled trailing slash using two-slash URL form', () => {
  // would-you-rather://categories// — same as above but for categories
  const { dir } = makeOpenLinkFlow('would-you-rather://categories//');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('extra path segments'),
      `error should mention extra segments — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preflight fails for unlock route with no category ID', () => {
  // would-you-rather:///unlock has no ID but only app/unlock/[id].tsx exists (no index route)
  const { dir } = makeOpenLinkFlow('would-you-rather:///unlock');
  try {
    const r = spawnSync(process.execPath, [SCRIPT], {
      env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
      encoding: 'utf8',
    });
    assert.ok(r.status !== 0, `should fail — output:\n${r.stdout}${r.stderr}`);
    assert.ok(
      (r.stdout + r.stderr).includes('requires a category ID'),
      `error should mention category ID required — output:\n${r.stdout}${r.stderr}`,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
