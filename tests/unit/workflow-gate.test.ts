/**
 * Structural checks for the authorization gates in GitHub Actions workflow files.
 * These tests guard against accidental removal of the security conditions.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { load } from 'js-yaml';

const ROOT = process.cwd();

function loadWorkflow(rel: string): Record<string, unknown> {
  const content = readFileSync(join(ROOT, rel), 'utf8');
  return load(content) as Record<string, unknown>;
}

function getJob(wf: Record<string, unknown>, name: string): Record<string, unknown> {
  const job = (wf.jobs as Record<string, unknown>)?.[name] as Record<string, unknown>;
  if (!job) throw new Error(`job '${name}' not found in workflow`);
  return job;
}

// ── ios-simulator-screenshots.yml ──────────────────────────────────────────

test('ios-simulator-screenshots: gate blocks triggering_actor mismatch (rerun guard)', () => {
  const wf = loadWorkflow('.github/workflows/ios-simulator-screenshots.yml');
  const gate = getJob(wf, 'gate');
  const condition = String(gate['if'] ?? '');
  assert.ok(
    condition.includes('triggering_actor') && condition.includes('actor'),
    `gate 'if' must reference triggering_actor and actor — got: ${condition}`,
  );
});

test('ios-simulator-screenshots: gate has administration:read permission for Collaborators API', () => {
  const wf = loadWorkflow('.github/workflows/ios-simulator-screenshots.yml');
  const gate = getJob(wf, 'gate');
  const perms = gate['permissions'] as Record<string, string> | undefined;
  assert.strictEqual(
    perms?.['administration'],
    'read',
    `gate job must have administration: read — got: ${JSON.stringify(perms)}`,
  );
});

test('ios-simulator-screenshots: gate checks write access for issues.labeled and issue_comment', () => {
  const wf = loadWorkflow('.github/workflows/ios-simulator-screenshots.yml');
  const gate = getJob(wf, 'gate');
  const steps = gate['steps'] as Array<Record<string, unknown>>;
  const permStep = steps.find(s => {
    const cond = String(s['if'] ?? '');
    // The step must guard both issues (labeled) and issue_comment events
    return cond.includes('issues') && cond.includes('issue_comment');
  });
  assert.ok(permStep !== undefined, 'gate must have a step guarding both issues.labeled and issue_comment');
  const stepJson = JSON.stringify(permStep);
  assert.ok(
    stepJson.includes('getCollaboratorPermissionLevel'),
    `gate permission step must call getCollaboratorPermissionLevel — step: ${stepJson}`,
  );
});

// ── apple-screenshots-69.yml ───────────────────────────────────────────────

test('apple-screenshots-69: upload job checks triggering_actor to block reruns', () => {
  const wf = loadWorkflow('.github/workflows/apple-screenshots-69.yml');
  const upload = getJob(wf, 'upload');
  const condition = String(upload['if'] ?? '');
  assert.ok(
    condition.includes('triggering_actor'),
    `upload job 'if' must check triggering_actor — got: ${condition}`,
  );
});

test('apple-screenshots-69: capture job checks triggering_actor to block reruns', () => {
  const wf = loadWorkflow('.github/workflows/apple-screenshots-69.yml');
  const capture = getJob(wf, 'capture');
  const condition = String(capture['if'] ?? '');
  assert.ok(
    condition.includes('triggering_actor'),
    `capture job 'if' must check triggering_actor — got: ${condition}`,
  );
});
