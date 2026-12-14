// Per-category "already requested" marker for kids routes (issue #541).
// Kids event IDs are random per tap (COPPA: no device linking), so the backend
// cannot deduplicate by category for the same child. This module uses
// localStorage (web only, never on native) to prevent a remount from sending
// a second request for the same category on the same device.
//
// No personal data is stored: just the category slug under a prefixed key.

const KEY_PREFIX = 'wyr_more_req_';

export function kidsRequestMarkerKey(categoryId: string): string {
  return `${KEY_PREFIX}${categoryId}`;
}

export function isKidsRequestMarked(categoryId: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(kidsRequestMarkerKey(categoryId));
  } catch {
    return false;
  }
}

export function markKidsRequest(categoryId: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(kidsRequestMarkerKey(categoryId), '1');
    }
  } catch {}
}
