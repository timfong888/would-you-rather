/**
 * Verifies that every app route is covered by the split-path BrandMark.
 *
 * Coverage strategy (matches the implementation):
 *
 *  A. Stack-header routes — covered by the global `headerLeft: () => <BrandMark>`
 *     in app/_layout.tsx.  Any route NOT in the explicit headerShown:false list
 *     gets the mark automatically.
 *
 *  B. Headerless routes — must import BrandMark directly (or via a component
 *     that does, e.g. SeoLandingPage).
 *
 * This is a static-analysis test: it reads file content, never renders React.
 * The test fails fast if BrandMark.tsx is missing or if a headerless screen
 * loses its import.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '../..');
const APP_DIR = join(ROOT, 'app');
const BRAND_MARK_PATH = join(ROOT, 'components/BrandMark.tsx');

// Routes that use headerShown: false and must carry BrandMark themselves
// (or via a shared component that imports it).
const HEADERLESS_ROUTES: Record<string, string> = {
  'index.tsx':          'direct import in screen file',
  'unlock/[id].tsx':    'direct import in screen file',
  'complete/[id].tsx':  'direct import in screen file',
  // SEO pages import SeoLandingPage which imports BrandMark
};

// Components that transitively bring in BrandMark (covers SEO pages etc.)
const BRAND_MARK_CARRIERS = ['SeoLandingPage'];

function fileContainsBrandMark(filepath: string): boolean {
  const src = readFileSync(filepath, 'utf8');
  return src.includes('BrandMark') || BRAND_MARK_CARRIERS.some(c => src.includes(c));
}

function listRouteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...listRouteFiles(full));
    } else if (entry.endsWith('.tsx') && !entry.startsWith('+')) {
      results.push(full);
    }
  }
  return results;
}

test('BrandMark component file exists', () => {
  assert.ok(existsSync(BRAND_MARK_PATH), `Missing: ${BRAND_MARK_PATH}`);
});

test('_layout.tsx wires BrandMark as global headerLeft', () => {
  const layout = readFileSync(join(APP_DIR, '_layout.tsx'), 'utf8');
  assert.ok(
    layout.includes('BrandMark') && layout.includes('headerLeft'),
    '_layout.tsx must import BrandMark and set it as headerLeft in screenOptions'
  );
});

test('SeoLandingPage component imports BrandMark (covers all SEO pages)', () => {
  const seoComp = readFileSync(join(ROOT, 'components/SeoLandingPage.tsx'), 'utf8');
  assert.ok(seoComp.includes('BrandMark'), 'SeoLandingPage must import BrandMark');
});

test('every headerless route renders BrandMark', () => {
  const failures: string[] = [];
  for (const [route, reason] of Object.entries(HEADERLESS_ROUTES)) {
    const filepath = join(APP_DIR, route);
    if (!existsSync(filepath)) {
      failures.push(`${route}: file not found (expected: ${reason})`);
      continue;
    }
    if (!fileContainsBrandMark(filepath)) {
      failures.push(`${route}: missing BrandMark (expected: ${reason})`);
    }
  }
  assert.equal(
    failures.length, 0,
    `Headerless routes missing BrandMark:\n${failures.map(f => `  - ${f}`).join('\n')}`
  );
});

test('no route file in app/ imports BrandMark with wrong path', () => {
  const wrongPaths: string[] = [];
  for (const filepath of listRouteFiles(APP_DIR)) {
    const src = readFileSync(filepath, 'utf8');
    const badImport = src.match(/from ['"][^'"]*BrandMark[^'"]*['"]/);
    if (badImport) {
      const importStr = badImport[0];
      if (!importStr.includes('@/components/BrandMark') && !importStr.includes('../components/BrandMark') && !importStr.includes('./BrandMark')) {
        wrongPaths.push(`${relative(ROOT, filepath)}: ${importStr}`);
      }
    }
  }
  assert.equal(
    wrongPaths.length, 0,
    `BrandMark imported from unexpected path:\n${wrongPaths.map(p => `  - ${p}`).join('\n')}`
  );
});
