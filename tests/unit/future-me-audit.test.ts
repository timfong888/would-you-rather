// Audit test for the Future Me category (issue #538, docs/specs/future-me-audit-rubric.md).
// Fails if a question is added without being listed in AUDIT_LIST, or if any two questions share option text.
// api/_lib/data.js sync is validated separately by: npm run verify:data
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { getCategoryQuestions } from '../../constants/questions';

// Every Future Me question id must be listed here.
// Add a new entry whenever a question is added to the category.
const AUDIT_LIST: string[] = [
  'kf-271', 'kf-83',  'kf-272', 'kf-278', 'kf-282', 'kf-71',  'kf-68',  'kf-81',
  'kf-273', 'kf-274', 'kf-275', 'kf-276', 'kf-277', 'kf-279', 'kf-280', 'kf-281',
  'kf-283', 'kf-284', 'kf-285', 'kf-286', 'kf-287', 'kf-288', 'kf-289', 'kf-290',
  'kf-291', 'kf-292', 'kf-293', 'kf-294', 'kf-295', 'kf-296', 'kf-312', 'kf-313',
  'kf-314', 'kf-315', 'kf-316',
];

let futureMeQuestions: ReturnType<typeof getCategoryQuestions>;
before(() => { futureMeQuestions = getCategoryQuestions('future-me'); });

test('every Future Me question is in the audit list and no audit id is missing from the data', () => {
  const dataIds = futureMeQuestions.map((q) => q.id);
  const auditSet = new Set(AUDIT_LIST);
  const dataSet = new Set(dataIds);

  for (const id of dataIds) {
    assert.ok(auditSet.has(id), `${id} is in the data but missing from AUDIT_LIST — add it and audit it`);
  }
  for (const id of AUDIT_LIST) {
    assert.ok(dataSet.has(id), `${id} is in AUDIT_LIST but not in the future-me category data`);
  }
  assert.equal(AUDIT_LIST.length, futureMeQuestions.length, 'AUDIT_LIST length must match future-me question count');
});

test('no two Future Me questions share the same option text', () => {
  const seen = new Map<string, string>();
  for (const q of futureMeQuestions) {
    for (const text of [q.optionA, q.optionB]) {
      const existing = seen.get(text);
      assert.ok(existing === undefined, `Duplicate option text in future-me: "${text}" appears in both ${existing} and ${q.id}`);
      seen.set(text, q.id);
    }
  }
});
