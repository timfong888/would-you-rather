#!/usr/bin/env node
/**
 * Tests the vercel.json ignoreCommand with two known commits from main:
 *   - a docs-only commit (should exit 0 → Vercel skips the build)
 *   - an app-code commit (should exit 1 → Vercel runs the build)
 *
 * Run: node scripts/test-ignore-command.mjs
 * Requires full git history (fetch-depth: 0).
 */
import { execSync, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vercelJson = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const ignoreCommand = vercelJson.ignoreCommand;
if (!ignoreCommand) throw new Error('ignoreCommand not found in vercel.json');

function runIgnore(prevSha, curSha) {
  try {
    execSync(ignoreCommand, {
      env: { ...process.env, VERCEL_GIT_PREVIOUS_SHA: prevSha, VERCEL_GIT_COMMIT_SHA: curSha },
      cwd: ROOT,
      stdio: 'pipe',
      shell: true,
    });
    return 0;
  } catch (e) {
    return e.status ?? 1;
  }
}

let failed = 0;

// Test 1: docs-only commit → exit 0 (skip build)
// 5491443: only changed docs/references/all-categories-redundant-tim-2026-12-06.png
// Parent:  101d1ff
{
  const result = runIgnore('101d1ff', '5491443');
  if (result === 0) {
    console.log('✓ docs-only commit: exit 0 (skip)');
  } else {
    console.error(`✗ docs-only commit: expected exit 0, got ${result}`);
    failed++;
  }
}

// Test 2: app-code commit → exit 1 (run build)
// 009cf88: changed app/, constants/, lib/
// Parent:  cba5e2b
{
  const result = runIgnore('cba5e2b', '009cf88');
  if (result === 1) {
    console.log('✓ app-code commit: exit 1 (run)');
  } else {
    console.error(`✗ app-code commit: expected exit 1, got ${result}`);
    failed++;
  }
}

// Test 3: missing VERCEL_GIT_PREVIOUS_SHA → exit 1 (run build, conservative)
{
  const result = runIgnore('', '5491443');
  if (result === 1) {
    console.log('✓ no previous SHA: exit 1 (run)');
  } else {
    console.error(`✗ no previous SHA: expected exit 1, got ${result}`);
    failed++;
  }
}

// Test 4: previous SHA not in the clone (git diff exits 128) → exit 1 (run build)
{
  const result = runIgnore('deadbeef'.repeat(5), '5491443');
  if (result === 1) {
    console.log('✓ missing previous SHA: exit 1 (run)');
  } else {
    console.error(`✗ missing previous SHA: expected exit 1, got ${result}`);
    failed++;
  }
}

if (failed > 0) {
  console.error(`\n${failed} test(s) failed.`);
  process.exit(1);
}
console.log('\nAll ignoreCommand tests passed.');
