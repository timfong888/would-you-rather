/**
 * Shared test fixtures and helpers — imported by unit tests to avoid re-declaring
 * the same AccessState base, category shortcuts, and source-reader in every file.
 */
import { readFileSync } from 'node:fs';
import { CATEGORIES } from '../../constants/questions';
import type { CategoryDef } from '../../constants/questions';
import type { AccessState } from '../../lib/access';

/** Zero-access baseline state used across most test files. */
export const baseState: AccessState = {
  ownerAccess: false,
  entitlements: new Set(),
  testUnlocks: new Set(),
  testUnlockEnabled: false,
};

/** Return a category by id; throws if not found. */
export const cat = (id: string): CategoryDef => {
  const found = CATEGORIES.find((c) => c.id === id);
  if (!found) throw new Error(`Category not found: ${id}`);
  return found;
};

/** All grown-up categories. */
export const adultCategories: CategoryDef[] = CATEGORIES.filter((c) => c.audience === 'adult');

/** All kids / teen categories. */
export const youngCategories: CategoryDef[] = CATEGORIES.filter((c) => c.audience !== 'adult');

/** Common per-test shortcuts. */
export const TD: CategoryDef = cat('tech-dystopia'); // 40q — two tranches
export const HL: CategoryDef = cat('high-life');     // 35q — two tranches

/** Build an AccessState that has the given entitlements and nothing else. */
export const withEntitlements = (...ids: string[]): AccessState => ({
  ...baseState,
  entitlements: new Set(ids),
});

/** Build an AccessState that simulates the web free-unlock flow (testUnlocks). */
export const webState = (grants: string[], enabled = true): AccessState => ({
  ...baseState,
  testUnlocks: new Set(grants),
  testUnlockEnabled: enabled,
});

/** Source file content with comments stripped (for string/code assertions only). */
export const sourceCode = (path: string): string =>
  readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
