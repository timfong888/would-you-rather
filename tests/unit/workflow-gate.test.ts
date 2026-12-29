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
  // 'actor' alone is not sufficient — triggering_actor contains 'actor' as a substring.
  // The guard must reference both github.triggering_actor and github.actor explicitly.
  assert.ok(
    condition.includes('triggering_actor') && condition.includes('github.actor'),
    `gate 'if' must reference triggering_actor and github.actor — got: ${condition}`,
  );
});

test('ios-simulator-screenshots: gate has no invalid permission keys (administration is not valid)', () => {
  const wf = loadWorkflow('.github/workflows/ios-simulator-screenshots.yml');
  const gate = getJob(wf, 'gate');
  const perms = gate['permissions'] as Record<string, string> | undefined;
  // 'administration' is NOT a valid GITHUB_TOKEN permission key; its presence caused
  // GitHub to reject the workflow YAML entirely (run 47376820905 had 0 jobs).
  assert.strictEqual(
    perms?.['administration'],
    undefined,
    `gate job must NOT have an administration key — got: ${JSON.stringify(perms)}`,
  );
  assert.strictEqual(
    perms?.['contents'],
    'read',
    `gate job must have contents: read — got: ${JSON.stringify(perms)}`,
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

// ── regression: /capture command is a prefix, not a substring match ──────────

test('ios-simulator-screenshots: gate uses startsWith for /capture command', () => {
  const wf = loadWorkflow('.github/workflows/ios-simulator-screenshots.yml');
  const gate = getJob(wf, 'gate');
  const condition = String(gate['if'] ?? '');
  assert.ok(
    condition.includes("startsWith(github.event.comment.body, '/capture')"),
    `gate must use startsWith for /capture — a substring match triggers on comments that merely mention the command. Got: ${condition}`,
  );
  assert.ok(
    !condition.includes("contains(github.event.comment.body, '/capture')"),
    `gate must not use contains for /capture body check — got: ${condition}`,
  );
});

// ── regression: agent actor allowlist bypasses write-access check ─────────────

test('ios-simulator-screenshots: gate allowlisted actors skip the write-access check', () => {
  const wf = loadWorkflow('.github/workflows/ios-simulator-screenshots.yml');
  const gate = getJob(wf, 'gate');
  const steps = gate['steps'] as Array<Record<string, unknown>>;
  const permStep = steps.find(s => {
    const name = String(s['name'] ?? '');
    return name.includes('write access');
  });
  assert.ok(permStep !== undefined, 'gate must have a write-access check step');
  const stepIf = String(permStep['if'] ?? '');
  assert.ok(
    stepIf.includes('CAPTURE_ACTOR_ALLOWLIST') && stepIf.includes('github.actor'),
    `write-access step must bypass allowlisted actors via CAPTURE_ACTOR_ALLOWLIST — got: ${stepIf}`,
  );
});

// ── regression: concurrency group must separate apply runs from capture runs ──

test('ios-simulator-screenshots: screenshots concurrency group is not a fixed string', () => {
  const wf = loadWorkflow('.github/workflows/ios-simulator-screenshots.yml');
  const screenshots = getJob(wf, 'screenshots');
  const concurrency = screenshots['concurrency'] as Record<string, unknown> | undefined;
  assert.ok(concurrency !== undefined, 'screenshots job must have a concurrency block');
  const group = String(concurrency['group'] ?? '');
  // A fixed 'ios-screenshots' group lets a capture-only issue_comment request cancel
  // an in-flight apple-screenshots-69.yml apply run. The group must vary by trigger type.
  assert.ok(
    group.includes('workflow_dispatch') || group.includes('event_name'),
    `screenshots concurrency group must distinguish apply vs capture runs (not a fixed string) — got: ${group}`,
  );
});
