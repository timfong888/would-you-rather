/**
 * Client-side boring-flag API (issue #539).
 *
 * Per-device dedup:
 * - Adults web: localStorage (stable across page loads).
 * - Adults native: AsyncStorage (stable across app relaunches — P1 fix).
 * - Kids (COPPA): no persistent storage. The UI in-flight guard prevents
 *   double-tap within a single request. Server-side dedup is not guaranteed
 *   across page loads / relaunches; this is an acknowledged Phase 1 limitation.
 *   The boring button IS shown for kids categories (required by issue #539).
 */
import { Platform } from 'react-native';
import { SITE_URL } from '@/constants/config';
import { isKidsQuestion } from '@/lib/kidsPaths';
import {
  getOrCreateBoringDeviceId,
  hasBoringFlagInStorage,
  markBoringFlagged,
  type KVStorage,
} from '@/lib/boring-storage';

function apiBase(): string {
  return Platform.OS === 'web' && typeof window !== 'undefined' ? '' : SITE_URL;
}

// Web localStorage wrapped as an async KVStorage.
function localStorageKV(): KVStorage | null {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return null;
  return {
    getItem: async (key) => { try { return localStorage.getItem(key); } catch { return null; } },
    setItem: async (key, value) => { try { localStorage.setItem(key, value); } catch {} },
  };
}

// Native AsyncStorage: lazy-imported so the web bundle never pulls it in.
async function nativeKV(): Promise<KVStorage> {
  const mod = await import('@react-native-async-storage/async-storage');
  return mod.default as KVStorage;
}

async function getStorage(): Promise<KVStorage | null> {
  if (Platform.OS === 'web') return localStorageKV();
  try { return await nativeKV(); } catch { return null; }
}

/**
 * Whether this device has already flagged the question as boring.
 * Always returns false for kids questions (COPPA: no stored device identifier).
 * Async because native requires AsyncStorage reads.
 */
export async function hasBoringFlag(questionId: string): Promise<boolean> {
  if (isKidsQuestion(questionId)) return false;
  const storage = await getStorage();
  if (!storage) return false;
  return hasBoringFlagInStorage(questionId, storage);
}

/**
 * Record a boring flag for this question on this device.
 * Returns true when the server accepted the request (new flag or already counted).
 * Returns false on network/server error so the caller can re-enable the button for retry.
 *
 * Adults: uses a stable per-device anonymous ID across relaunches (P1 fix for native).
 * Kids: sends with no visitorId; in-flight guard in the UI prevents same-request double-tap.
 */
export async function flagBoring(questionId: string): Promise<boolean> {
  const kids = isKidsQuestion(questionId);

  if (kids) {
    // COPPA: no persistent device identifier. The server stores a random device_key
    // per request. The in-flight ref in app/game/[id].tsx blocks double-tap within
    // one request. Per-reload dedup is not provided; the Phase 1 count is an
    // over-estimate for kids — acceptable, documented, and not PII.
    try {
      const res = await fetch(`${apiBase()}/api/boring`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questionId }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  // Adult path ──────────────────────────────────────────────────────────────
  const storage = await getStorage();
  if (storage && await hasBoringFlagInStorage(questionId, storage)) return false;

  const deviceId = storage ? await getOrCreateBoringDeviceId(storage) : null;

  try {
    const res = await fetch(`${apiBase()}/api/boring`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ questionId, visitorId: deviceId }),
    });
    if (res.ok && storage) {
      await markBoringFlagged(questionId, storage);
      const data = await res.json().catch(() => ({}));
      return !!(data as any).counted;
    }
  } catch {
    // network error: not counted, local state unchanged so retry is possible
  }
  return false;
}
