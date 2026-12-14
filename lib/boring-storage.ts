/**
 * Pure, injectable boring-flag storage (issue #539).
 * KVStorage is the same async interface as themeStorage.ts, satisfied by
 * AsyncStorage on native and by the localStorage shim or a test double on web/tests.
 *
 * Keeping this module free of React Native imports means it can be unit-tested
 * in Node without mocking the full platform.
 */

export const BORING_KEY = 'wyr_boring_v1';
export const BORING_DEVICE_KEY = 'wyr_boring_device_v1';

function newUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export interface KVStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

/**
 * Returns a stable anonymous device ID for boring flags.
 * Creates one on first call and persists it via `storage`. On a fresh install
 * the same physical device returns the same UUID on every subsequent launch.
 *
 * This is the fix for the native-relaunch P1: previously `getOrCreateVisitorId()`
 * returned a fresh UUID on every native call, so relaunching generated a new
 * device_key that the DB unique constraint accepted as a different device.
 */
export async function getOrCreateBoringDeviceId(storage: KVStorage): Promise<string> {
  try {
    const existing = await storage.getItem(BORING_DEVICE_KEY);
    if (existing) return existing;
    const id = newUuid();
    await storage.setItem(BORING_DEVICE_KEY, id);
    return id;
  } catch {
    return newUuid(); // storage unavailable: session-only fallback
  }
}

/** Returns true if the question has already been flagged in this storage. */
export async function hasBoringFlagInStorage(questionId: string, storage: KVStorage): Promise<boolean> {
  try {
    const raw = await storage.getItem(BORING_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return !!(parsed && typeof parsed === 'object' && parsed[questionId]);
  } catch {
    return false;
  }
}

/** Marks a question as flagged in this storage. */
export async function markBoringFlagged(questionId: string, storage: KVStorage): Promise<void> {
  try {
    const raw = await storage.getItem(BORING_KEY);
    const existing: Record<string, true> = (raw ? JSON.parse(raw) : null) ?? {};
    await storage.setItem(BORING_KEY, JSON.stringify({ ...existing, [questionId]: true as const }));
  } catch {}
}
