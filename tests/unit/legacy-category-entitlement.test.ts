import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getAccessibleQuestions } from '../../constants/questions';
import { categoryUnlockSummary } from '../../lib/categoryAccess';
import { openTranchesFor } from '../../lib/access';
import { baseState, cat } from './fixtures';

test('#479: a legacy Career Climber purchase opens its whole category and does not affect another row', () => {
  const career = cat('career-climber');
  const other = cat('tech-dystopia');
  // `cat_<id>` is the entitlement attached to the pre-tranche product that
  // buyers already purchased. New purchases use cat_<id>_1 instead.
  const state = { ...baseState, entitlements: new Set(['cat_career-climber']) };

  const careerAccess = openTranchesFor(state, career);
  const otherAccess = openTranchesFor(state, other);
  assert.equal(careerAccess, true, 'the legacy paid category opens every question');
  assert.equal(getAccessibleQuestions(career, careerAccess).length, getAccessibleQuestions(career, true).length);

  const careerRow = categoryUnlockSummary(careerAccess, career);
  const otherRow = categoryUnlockSummary(otherAccess, other);
  assert.deepEqual(
    { kind: careerRow.kind, open: careerRow.openCount, total: careerRow.totalCount },
    { kind: 'fullyUnlocked', open: careerRow.totalCount, total: careerRow.totalCount },
  );
  assert.deepEqual(
    { kind: otherRow.kind, open: otherRow.openCount },
    { kind: 'freeOnly', open: 5 },
    'an entitlement for Career Climber must not unlock another category row',
  );
});
