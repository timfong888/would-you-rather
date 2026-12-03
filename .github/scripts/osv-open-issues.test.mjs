/**
 * Tests for openOsvIssues.
 *
 * Test 1: running with the same input twice creates exactly 1 issue (not 18 or 2).
 * Test 2: matching issue on page 2 (>100 existing issues) is not duplicated.
 * Test 3: a new advisory on a second scan comments on the existing issue instead of
 *         creating a duplicate.
 * Test 4: --recursive lockfiles produce duplicate findings; each advisory is listed once.
 *
 * Usage: node .github/scripts/osv-open-issues.test.mjs
 * Exit 0 = pass, exit 1 = fail.
 */
import assert from 'node:assert/strict';
import { openOsvIssues } from './osv-open-issues.mjs';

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

/** Build a realistic issue body for tar@7.5.24 containing the given GHSA IDs. */
function buildTarBody(ghsaIds, date = '2026-12-03') {
  const lines = ghsaIds.map(id =>
    `- [${id}](https://osv.dev/vulnerability/${id}) **HIGH**: tar vulnerability`
  );
  return [
    '**Package:** `tar@7.5.24` (npm)',
    '**Highest severity:** HIGH',
    `**Vulnerabilities (${ghsaIds.length}):**`,
    ...lines,
    '',
    `*Found by OSV-Scanner on ${date}.*`,
  ].join('\n');
}

/** Returns a fresh GitHub mock and shared state arrays for one test scenario. */
function makeState() {
  const issues = [];   // { title, body, number }
  const comments = [];
  let nextNumber = 1;
  function makeGithub() {
    return {
      paginate: async (_fn, _params) => issues.map(i => ({ ...i })),
      rest: {
        issues: {
          getLabel: async () => {},
          createLabel: async () => {},
          listForRepo: async () => ({ data: issues.map(i => ({ ...i })) }),
          create: async ({ title, body }) => issues.push({ title, body, number: nextNumber++ }),
          createComment: async (p) => comments.push(p),
          update: async ({ issue_number, body }) => {
            const issue = issues.find(i => i.number === issue_number);
            if (issue) issue.body = body;
          },
        },
      },
    };
  }
  return { issues, comments, makeGithub };
}

// --- Test 1: two-run dedup ---
console.log('Test 1 — Run 1 …');
const s1 = makeState();
await openOsvIssues({ github: s1.makeGithub(), context: mockContext, findings, today: '2026-12-03' });

console.log('Test 1 — Run 2 (same input, same open-issues state) …');
await openOsvIssues({ github: s1.makeGithub(), context: mockContext, findings, today: '2026-12-03' });

assert.equal(s1.issues.length, 1,
  `Expected exactly 1 issue for 18 findings across 2 runs, got ${s1.issues.length}`);
assert.equal(s1.comments.length, 0,
  `Expected no comments on second run with identical findings, got ${s1.comments.length}`);
console.log(`PASS — 1 issue created, 0 spurious comments: "${s1.issues[0].title}"`);

// --- Test 2: matching issue on page 2 (>100 existing issues) ---
console.log('\nTest 2 — matching issue on page 2 …');

// 100 "other" issues fill page 1; tar issue is at index 100 (page 2), body has all 18 GHSAs
const fakeExistingIssues = Array.from({ length: 100 }, (_, i) => ({
  title: `OSV: other-pkg@1.${i}.0 [npm]`,
  number: i + 1,
  body: '',
}));
fakeExistingIssues.push({ title: 'OSV: tar@7.5.24 [npm]', number: 101, body: buildTarBody(TAR_GHSAS) });

const newIssues2 = [];
const comments2 = [];
function makeGithub2(existingIssues) {
  return {
    paginate: async (_fn, _params) => existingIssues,
    rest: {
      issues: {
        getLabel: async () => {},
        createLabel: async () => {},
        listForRepo: async () => ({ data: existingIssues.slice(0, 100) }),
        create: async ({ title, body }) => newIssues2.push({ title, body }),
        createComment: async (p) => comments2.push(p),
        update: async () => {},
      },
    },
  };
}

await openOsvIssues({
  github: makeGithub2(fakeExistingIssues),
  context: mockContext,
  findings,
  today: '2026-12-03',
});

assert.equal(newIssues2.length, 0,
  `Expected 0 new issues when tar is on page 2, got ${newIssues2.length}`);
assert.equal(comments2.length, 0,
  `Expected 0 comments when tar body already has all GHSAs, got ${comments2.length}`);
console.log('PASS — no duplicate created when matching issue is on page 2');

// --- Test 3: new advisory triggers a comment on the existing issue ---
console.log('\nTest 3 — new advisory on second scan …');
const s3 = makeState();
const newGHSA = 'GHSA-newv-ulne-rab1';

// Run 1: 18 GHSAs → creates one issue
await openOsvIssues({ github: s3.makeGithub(), context: mockContext, findings, today: '2026-12-03' });

// Run 2: 19 GHSAs (one new critical) → should comment on the existing issue, not create a new one
const findings19 = [
  ...findings,
  { name: 'tar', version: '7.5.24', ecosystem: 'npm', id: newGHSA, sev: 'CRITICAL', summary: 'new critical advisory' },
];
await openOsvIssues({ github: s3.makeGithub(), context: mockContext, findings: findings19, today: '2026-12-04' });

assert.equal(s3.issues.length, 1,
  `Expected 1 issue (not 2) when new advisory found, got ${s3.issues.length}`);
assert.equal(s3.comments.length, 1,
  `Expected 1 comment for new advisory, got ${s3.comments.length}`);
assert.ok(s3.comments[0].body.includes(newGHSA),
  `Comment should reference the new GHSA ID ${newGHSA}`);

// Header fields should be updated: severity escalated to CRITICAL, count bumped to 19
assert.ok(s3.issues[0].body.includes('**Highest severity:** CRITICAL'),
  `Body should show CRITICAL severity after new advisory, got: ${s3.issues[0].body.slice(0, 200)}`);
assert.ok(s3.issues[0].body.includes('**Vulnerabilities (19):**'),
  `Body should show count 19 after new advisory, got: ${s3.issues[0].body.slice(0, 200)}`);

// Run 3: same 19 GHSAs again — body now contains newGHSA (via osv.dev URL), so no second comment
await openOsvIssues({ github: s3.makeGithub(), context: mockContext, findings: findings19, today: '2026-12-05' });
assert.equal(s3.issues.length, 1,
  `Expected still 1 issue after 3rd run, got ${s3.issues.length}`);
assert.equal(s3.comments.length, 1,
  `Expected still 1 comment after 3rd run (no repeat), got ${s3.comments.length}`);
console.log(`PASS — comment posted for new advisory, header updated, no repeat on 3rd scan`);

// --- Test 4: --recursive lockfile dedup (same advisory from multiple lockfiles) ---
console.log('\nTest 4 — recursive lockfile dedup …');
const s4 = makeState();

// Same 18 GHSAs appearing twice each, as if from two lockfiles
const findingsDoubled = [...findings, ...findings];

await openOsvIssues({ github: s4.makeGithub(), context: mockContext, findings: findingsDoubled, today: '2026-12-03' });

assert.equal(s4.issues.length, 1,
  `Expected 1 issue for doubled findings, got ${s4.issues.length}`);
assert.ok(s4.issues[0].body.includes('**Vulnerabilities (18):**'),
  `Expected 18 unique vulnerabilities listed, body was: ${s4.issues[0].body}`);
assert.equal(s4.comments.length, 0,
  `Expected no comments for single-run recursive dedup, got ${s4.comments.length}`);
console.log('PASS — each advisory listed once despite appearing in two lockfiles');

// --- Test 5: CVE-style IDs are recognised by the osv.dev URL parser ---
console.log('\nTest 5 — CVE-style ID dedup …');
const s5 = makeState();
const cveFindings = [{
  name: 'some-pkg', version: '1.0.0', ecosystem: 'npm',
  id: 'CVE-2024-12345', sev: 'HIGH', summary: 'CVE vulnerability',
}];

// Run 1: create issue with CVE ID
await openOsvIssues({ github: s5.makeGithub(), context: mockContext, findings: cveFindings, today: '2026-12-03' });
assert.equal(s5.issues.length, 1, `Expected 1 issue for CVE finding, got ${s5.issues.length}`);
assert.ok(s5.issues[0].body.includes('CVE-2024-12345'), `Body should contain the CVE ID`);

// Run 2: same CVE — the GHSA-only regex would miss it; URL-based parse must catch it
await openOsvIssues({ github: s5.makeGithub(), context: mockContext, findings: cveFindings, today: '2026-12-03' });
assert.equal(s5.issues.length, 1, `Expected still 1 issue (no duplicate for CVE), got ${s5.issues.length}`);
assert.equal(s5.comments.length, 0, `Expected 0 comments for identical CVE across 2 runs, got ${s5.comments.length}`);
console.log('PASS — CVE-style IDs recognised via osv.dev URL parsing, no duplicate issue');
