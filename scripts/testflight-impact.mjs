#!/usr/bin/env node
// Classify changed files to decide if a TestFlight build is needed.
// Reads: CHANGED_FILES (newline-separated file paths), IMPACT_PROJECT (e.g. neville)
// Writes: build=true/false, reason to $GITHUB_OUTPUT and stdout.
import * as fs from 'node:fs';

// Directories whose changes require an iOS build, per project
const NATIVE_DIRS = {
  neville: ['native/', 'ios-shell/'],
};

const project = process.env.IMPACT_PROJECT;
const rawFiles = process.env.CHANGED_FILES ?? '';
const outputFile = process.env.GITHUB_OUTPUT;

const dirs = NATIVE_DIRS[project];
if (!dirs) {
  console.error(`IMPACT_PROJECT must be one of: ${Object.keys(NATIVE_DIRS).join(', ')}`);
  process.exit(1);
}

const changedFiles = rawFiles.split('\n').map((f) => f.trim()).filter(Boolean);
const matched = changedFiles.filter((f) => dirs.some((d) => f.startsWith(d)));
const build = matched.length > 0;
const reason = build
  ? `${matched.length} native file(s) changed: ${matched.slice(0, 3).join(', ')}${matched.length > 3 ? ` (+${matched.length - 3} more)` : ''}`
  : `No iOS files changed under ${dirs.join(', ')} (${changedFiles.length} total); skipping build`;

process.stdout.write(`build=${build}\nreason=${reason}\n`);
if (outputFile) {
  fs.appendFileSync(outputFile, `build=${build}\nreason=${reason}\n`);
}
