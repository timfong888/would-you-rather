import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const appJson = JSON.parse(readFileSync(join(__dirname, '../../app.json'), 'utf8'));
const splash: Record<string, unknown> = appJson?.expo?.splash ?? {};

test('splash has no image (blob removed)', () => {
  assert.equal(
    splash.image,
    undefined,
    'splash.image must not be set — remove the blob splash asset',
  );
});

test('splash keeps dark background #0F0F1A', () => {
  assert.equal(
    splash.backgroundColor,
    '#0F0F1A',
    'dark background must be preserved to avoid a white flash',
  );
});
