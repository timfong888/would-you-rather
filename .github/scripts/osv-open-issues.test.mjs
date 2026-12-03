/**
 * Deduplication test for openOsvIssues.
 * Verifies that running with the same input twice creates exactly 1 issue (not 18 or 2).
 *
 * Usage: node .github/scripts/osv-open-issues.test.mjs
 * Exit 0 = pass, exit 1 = fail.
 */
import assert from 'node:assert/strict';
import { openOsvIssues } from './osv-open-issues.mjs';

// --- mock GitHub API ---
const createdIssues = [];
function makeGithub() {
  return {
    rest: {
      issues: {
        getLabel: async () => {},
        createLabel: async () => {},
        listForRepo: async () => ({
          data: createdIssues.map((t, i) => ({ title: t, number: i + 1 })),
        }),
        create: async ({ title }) => {
          createdIssues.push(title);
        },
      },
    },
  };
}
const mockContext = { repo: { owner: 'test', repo: 'test' } };

// 18 GHSAs for tar@7.5.24 (the actual set that produced issues 398-415)
const TAR_GHSAS = [
  'GHSA-25mm-r35j-6hgm', 'GHSA-3wwj-8j6r-q339', 'GHSA-4pf9-5fpx-xmr6',
  'GHSA-6wwr-g865-f46r', 'GHSA-72fp-85cc-g945', 'GHSA-7c32-79xj-j3jp',
  'GHSA-98v3-7xjr-fg83', 'GHSA-9hmx-4f52-v64x', 'GHSA-ffhw-4r4q-5cwv',
  'GHSA-gvrf-jx37-rjv5', 'GHSA-hqgx-p3r3-2cfg', 'GHSA-jmj2-9c5q-vw73',
  'GHSA-mhqm-9wj8-w7r4', 'GHSA-mpg7-vg3p-wc3m', 'GHSA-qv2w-fc3h-pm27',
  'GHSA-rgjp-p5j7-w36x', 'GHSA-wpwg-r92p-fjjh', 'GHSA-xm6h-2993-3ch9',
];
const findings = TAR_GHSAS.map(id => ({
  name: 'tar', version: '7.5.24', ecosystem: 'npm',
  id, sev: 'HIGH', summary: 'tar vulnerability',
}));

// --- run twice with same input ---
console.log('Run 1 …');
await openOsvIssues({ github: makeGithub(), context: mockContext, findings, today: '2026-12-03' });

console.log('Run 2 (same input, same open-issues state) …');
await openOsvIssues({ github: makeGithub(), context: mockContext, findings, today: '2026-12-03' });

// --- assert ---
assert.equal(
  createdIssues.length, 1,
  `Expected exactly 1 issue for 18 findings across 2 runs, got ${createdIssues.length}`,
);
console.log(`\nPASS — created ${createdIssues.length} issue: "${createdIssues[0]}"`);
