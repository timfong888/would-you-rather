// Per-category "already requested" marker for kids routes (issue #541).
// Kids event IDs are random per tap (COPPA: no device linking), so the backend
// cannot deduplicate by category for the same child. This module uses a
// module-level Set (survives component remounts; works on web and React Native)
// plus localStorage (web only, additional persistence across page reloads) to
// prevent a remount from sending a second request for the same category.
//
// No personal data is stored: just the category slug under a prefixed key.

const KEY_PREFIX = 'wyr_more_req_';

// Primary guard: persists across component unmount/remount within one app session.
// On React Native, localStorage is unavailable, so this Set is the only barrier.
const _requested = new Set<string>();

export function kidsRequestMarkerKey(categoryId: string): string {
  return `${KEY_PREFIX}${categoryId}`;
}

export function isKidsRequestMarked(categoryId: string): boolean {
  if (_requested.has(categoryId)) return true;
  try {
    if (typeof localStorage !== 'undefined' && !!localStorage.getItem(kidsRequestMarkerKey(categoryId))) {
      _requested.add(categoryId); // warm the in-memory cache from web storage on reload
      return true;
    }
  } catch {}
  return false;
}

export function markKidsRequest(categoryId: string): void {
  _requested.add(categoryId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(kidsRequestMarkerKey(categoryId), '1');
    }
  } catch {}
}

// Exposed for tests only — resets the in-memory set so tests are isolated.
export function _clearForTest(categoryId?: string): void {
  if (categoryId !== undefined) {
    _requested.delete(categoryId);
  } else {
    _requested.clear();
  }
}
