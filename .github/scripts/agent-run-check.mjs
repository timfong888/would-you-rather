#!/usr/bin/env node
// Checks WORKFLOW_NAME against .github/agent-run-allowlist.json.
// Writes to GITHUB_OUTPUT: valid, gate, workflow_file, error_msg.
import { appendFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const allowlistPath = join(__dir, '..', 'agent-run-allowlist.json');

const outputFile = process.env.GITHUB_OUTPUT;
function out(key, value) {
  if (outputFile) appendFileSync(outputFile, `${key}=${value}\n`);
  else process.stdout.write(`${key}=${value}\n`);
}

const name = (process.env.WORKFLOW_NAME ?? '').trim();
const allowlist = JSON.parse(readFileSync(allowlistPath, 'utf8'));
const entry = Object.prototype.hasOwnProperty.call(allowlist.workflows, name)
  ? allowlist.workflows[name]
  : undefined;

if (!entry) {
  out('valid', 'false');
  out('gate', 'none');
  out('workflow_file', '');
  out('error_msg', `'${name}' is not in the agent-run allowlist`);
  process.exit(0);
}

out('valid', 'true');
out('gate', entry.gate);
out('workflow_file', entry.file);
out('error_msg', '');
