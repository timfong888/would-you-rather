// Per-category "already requested" marker for kids routes (issue #541).
// Kids event IDs are random per tap (COPPA: no device linking) so the backend
// cannot deduplicate by category. The in-memory Set prevents a remount within
// the same app session from firing a second request.
//
// No persistent storage is written for kids routes. COPPA prohibits any
// cross-session state that could be tied to a device or child.

const KEY_PREFIX = 'wyr_more_req_';

// In-memory guard: persists across component unmount/remount in one app session.
const _requested = new Set<string>();

export function kidsRequestMarkerKey(categoryId: string): string {
  return `${KEY_PREFIX}${categoryId}`;
}

export function isKidsRequestMarked(categoryId: string): boolean {
  return _requested.has(categoryId);
}

export function markKidsRequest(categoryId: string): void {
  // In-memory only — no localStorage, no AsyncStorage (COPPA: no cross-restart state).
  _requested.add(categoryId);
}

// Generates a one-time anonymous event_id for a kids "request more" tap.
// Uses crypto.randomUUID() where available; falls back to Math.random for
// environments that lack the Web Crypto API (e.g. older Hermes builds).
// The resulting UUID is never stored against a device or user account (COPPA).
export function genAnonymousEventId(categoryId: string): string {
  let id: string;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    id = crypto.randomUUID();
  } else {
    id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }
  return `more-requested:${id}:${categoryId}`;
}

// Exposed for tests only — resets the in-memory set so tests are isolated.
export function _clearForTest(categoryId?: string): void {
  if (categoryId !== undefined) {
    _requested.delete(categoryId);
  } else {
    _requested.clear();
  }
}
