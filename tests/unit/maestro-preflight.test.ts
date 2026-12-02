/**
 * Tests for scripts/store/check-maestro-flows.mjs
 *
 * Verifies that the preflight check:
 *   1) passes on the current .maestro/screenshots flows (clean state on main)
 *   2) fails and reports the missing text when a flow asserts a stale string
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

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
