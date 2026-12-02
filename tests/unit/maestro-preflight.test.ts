/**
 * Tests for scripts/store/check-maestro-flows.mjs
 *
 * Verifies that the preflight check:
 *  1. passes on all current .maestro/screenshots flows together
 *  2. each named flow passes the check in isolation
 *  3. fails and names the stale text when a flow asserts a string not in the app
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, describe } from 'node:test';

const SCRIPT = join(process.cwd(), 'scripts/store/check-maestro-flows.mjs');
const FLOWS_DIR = join(process.cwd(), '.maestro/screenshots');

/** Run the preflight script against `dir`, return { status, output }. */
function runPreflight(dir: string) {
  const result = spawnSync(process.execPath, [SCRIPT], {
    env: { ...process.env, MAESTRO_SCREENSHOTS_DIR: dir },
    encoding: 'utf8',
  });
  return { status: result.status, output: (result.stdout ?? '') + (result.stderr ?? '') };
}

/** Create a temp dir with a single YAML flow containing a given visible assertion. */
function makeTempFlow(visibleText: string): string {
  const dir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'));
  writeFileSync(
    join(dir, 'test-flow.yaml'),
    [
      'appId: com.timfong888.wouldyourather',
      'name: Test',
      '---',
      '- extendedWaitUntil:',
      `    visible: "${visibleText}"`,
      '    timeout: 1000',
    ].join('\n'),
  );
  return dir;
}

/** Run the preflight against a single-assertion temp dir; always cleans up. */
function withTempFlow(
  visibleText: string,
  check: (r: { status: number | null; output: string }) => void,
): void {
  const dir = makeTempFlow(visibleText);
  try {
    check(runPreflight(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// All-flows pass
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Per-flow: each named flow passes individually
// ---------------------------------------------------------------------------

describe('individual flows pass the preflight check', () => {
  const flows = readdirSync(FLOWS_DIR).filter((f) => f.endsWith('.yaml')).sort();

  for (const flowFile of flows) {
    test(`${flowFile}`, () => {
      const dir = mkdtempSync(
        join(process.cwd(), 'store', 'ios', 'screenshots', 'preflight-test-'),
      );
      try {
        copyFileSync(join(FLOWS_DIR, flowFile), join(dir, flowFile));
        const { status, output } = runPreflight(dir);
        assert.strictEqual(
          status,
          0,
          `${flowFile} preflight should pass — output:\n${output}`,
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Stale assertion detection
// ---------------------------------------------------------------------------

describe('stale assertion detection', () => {
  test('wrong option text: "Have a private submarine" is caught', () => {
    withTempFlow('Have a private submarine', ({ status, output }) => {
      assert.ok(status !== 0, 'should exit non-zero');
      assert.ok(output.includes('Have a private submarine'), `missing text name in output:\n${output}`);
    });
  });

  test('invented screen text not in any source file is caught', () => {
    withTempFlow('xyzzy_this_cannot_exist_in_source_12345', ({ status, output }) => {
      assert.ok(status !== 0, 'should exit non-zero');
      assert.ok(output.includes('xyzzy_this_cannot_exist_in_source_12345'), `output:\n${output}`);
    });
  });

  test('correct option text passes: "Have a private yacht with a full crew"', () => {
    withTempFlow('Have a private yacht with a full crew', ({ status, output }) => {
      assert.strictEqual(status, 0, `should pass — output:\n${output}`);
    });
  });
});
