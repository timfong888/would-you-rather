/**
 * Per-flow Maestro assertion tests.
 *
 * Extends maestro-preflight.test.ts with individual flow tests and additional
 * stale-assertion demos.  Uses the same MAESTRO_SCREENSHOTS_DIR env-var
 * approach as the preflight script so tests are hermetic.
 *
 * Tests:
 *  1. Each named flow in .maestro/screenshots/ passes the preflight check.
 *  2. Stale assertion: wrong option text is caught and named.
 *  3. Stale assertion: wrong screen text (not in any source file) is caught.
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
  const dir = mkdtempSync(join(process.cwd(), 'store', 'ios', 'screenshots', 'test-tmp-'));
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

// ---------------------------------------------------------------------------
// Per-flow tests: each named flow must pass the check individually
// ---------------------------------------------------------------------------

describe('individual flows pass the preflight check', () => {
  const flows = readdirSync(FLOWS_DIR).filter((f) => f.endsWith('.yaml')).sort();

  for (const flowFile of flows) {
    test(`${flowFile}`, () => {
      const dir = mkdtempSync(
        join(process.cwd(), 'store', 'ios', 'screenshots', 'test-tmp-'),
      );
      try {
        // Copy only this single flow into the temp dir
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
// Stale assertion demos (CHECK requirement):
//   preflight FAILS on deliberate stale text, PASSES on main
// ---------------------------------------------------------------------------

describe('stale assertion detection', () => {
  test('wrong option text: "Have a private submarine" is caught', () => {
    const dir = makeTempFlow('Have a private submarine');
    try {
      const { status, output } = runPreflight(dir);
      assert.ok(status !== 0, 'should exit non-zero');
      assert.ok(output.includes('Have a private submarine'), `missing text name in output:\n${output}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('invented screen text not in any source file is caught', () => {
    const dir = makeTempFlow('xyzzy_this_cannot_exist_in_source_12345');
    try {
      const { status, output } = runPreflight(dir);
      assert.ok(status !== 0, 'should exit non-zero');
      assert.ok(output.includes('xyzzy_this_cannot_exist_in_source_12345'), `output:\n${output}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('correct option text passes: "Have a private yacht with a full crew"', () => {
    const dir = makeTempFlow('Have a private yacht with a full crew');
    try {
      const { status, output } = runPreflight(dir);
      assert.strictEqual(status, 0, `should pass — output:\n${output}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
