// ASC Notes field limit: 4,000 characters. This test fails the build when reviewNotes
// would be rejected on upload. Set the limit one character below the Apple cap so a
// single accidental character does not silently push the text over.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ASC_NOTES_LIMIT = 4000;

test('reviewNotes is under the 4,000-character ASC limit', () => {
  const listing = JSON.parse(
    readFileSync(join(process.cwd(), 'store/ios/listing-final.json'), 'utf8')
  );
  const notes: string = listing?.reviewContact?.reviewNotes ?? '';
  assert.ok(
    notes.length > 0,
    'reviewContact.reviewNotes is empty — was the field removed?'
  );
  assert.ok(
    notes.length < ASC_NOTES_LIMIT,
    `reviewNotes is ${notes.length} characters — must be under ${ASC_NOTES_LIMIT} (Apple Notes field limit)`
  );
});
