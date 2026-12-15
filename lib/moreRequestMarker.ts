// Per-category "already requested" marker for kids routes (issue #541).
// Kids event IDs are random per tap (COPPA: no device linking), so the backend
// cannot deduplicate by category for the same child. This module uses:
//   - an in-memory Set   : survives remounts within one app session (web + native)
//   - localStorage        : survives page reloads on web
//   - AsyncStorage        : survives full app restarts on native (P1 fix)
//
// No personal data is stored: only the category slug under a prefixed key.

const KEY_PREFIX = 'wyr_more_req_';

// In-memory guard: persists across component unmount/remount in one session.
const _requested = new Set<string>();

// Async storage abstraction for native persistence across app restarts.
// undefined = not yet resolved; null = unavailable; object = available.
type AsyncStorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};
let _nativeStorage: AsyncStorageLike | null | undefined = undefined;

function getNativeStorage(): AsyncStorageLike | null {
  if (_nativeStorage !== undefined) return _nativeStorage;
  if (typeof localStorage !== 'undefined') {
    // Web: localStorage already provides reload-persistence; skip AsyncStorage.
    _nativeStorage = null;
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    _nativeStorage = require('@react-native-async-storage/async-storage').default as AsyncStorageLike;
  } catch {
    _nativeStorage = null;
  }
  return _nativeStorage;
}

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

// Inject a mock storage in tests so we can verify writes without React Native.
export function _setAsyncStorageForTest(s: AsyncStorageLike | null): void {
  _nativeStorage = s;
}

export function markKidsRequest(categoryId: string): void {
  _requested.add(categoryId);
  const key = kidsRequestMarkerKey(categoryId);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, '1');
    } else {
      getNativeStorage()?.setItem(key, '1').catch(() => {});
    }
  } catch {}
}

// Reads the native persistent marker into the in-memory Set.
// Called once on component mount to restore state after an app restart.
// Returns true if the marker was found (button should be shown as already-requested).
export async function hydrateKidsMarker(categoryId: string): Promise<boolean> {
  if (_requested.has(categoryId)) return true;
  const storage = getNativeStorage();
  if (!storage) return false;
  try {
    const v = await storage.getItem(kidsRequestMarkerKey(categoryId));
    if (v) {
      _requested.add(categoryId);
      return true;
    }
  } catch {}
  return false;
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
