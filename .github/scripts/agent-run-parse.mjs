#!/usr/bin/env node
// Parses /run <workflow> [key=value ...] from COMMENT_BODY.
// Writes to GITHUB_OUTPUT: workflow, inputs_json.
import { appendFileSync } from 'node:fs';

const body = process.env.COMMENT_BODY ?? '';
const outputFile = process.env.GITHUB_OUTPUT;

function out(key, value) {
  if (outputFile) appendFileSync(outputFile, `${key}=${value}\n`);
  else process.stdout.write(`${key}=${value}\n`);
}

const match = body.trim().match(/^\/run\s+([^\s]+)(.*)?$/s);
if (!match) {
  out('workflow', '');
  out('inputs_json', '{}');
  process.exit(0);
}

const workflow = match[1].trim();
const rest = (match[2] ?? '').trim();
const inputs = {};

if (rest) {
  // Match key=value pairs; value may be double-quoted (supports spaces inside quotes)
  const pairs = rest.match(/([^\s=]+)=("(?:[^"\\]|\\.)*"|[^\s]+)/g) ?? [];
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    const k = pair.slice(0, eq);
    let v = pair.slice(eq + 1);
    if (v.startsWith('"') && v.endsWith('"')) {
      v = v.slice(1, -1).replace(/\\"/g, '"');
    }
    inputs[k] = v;
  }
}

out('workflow', workflow);
out('inputs_json', JSON.stringify(inputs));
