/**
 * Client-side boring-flag API (issue #539) — platform wrapper.
 * Pure, testable logic lives in lib/boring-storage.ts (hasBoringFlagCore /
 * flagBoringCore). This file only resolves platform-specific dependencies
 * (React Native / AsyncStorage / localStorage) and wires them in.
 *
 * Per-device dedup:
 * - All adults: stable anonymous device ID (web → localStorage; native → AsyncStorage).
 * - All kids (COPPA): per-question local marker only — no device id ever stored or sent.
 *   After the first flag, the button shows "noted" on every subsequent load.
 */
import { Platform } from 'react-native';
import { SITE_URL } from '@/constants/config';
import { isKidsQuestion } from '@/lib/kidsPaths';
import {
  getOrCreateBoringDeviceId,
  hasBoringFlagCore,
  flagBoringCore,
  type KVStorage,
} from '@/lib/boring-storage';

function apiBase(): string {
  return Platform.OS === 'web' && typeof window !== 'undefined' ? '' : SITE_URL;
}

function localStorageKV(): KVStorage | null {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return null;
  return {
    getItem: async (key) => { try { return localStorage.getItem(key); } catch { return null; } },
    setItem: async (key, value) => { try { localStorage.setItem(key, value); } catch {} },
  };
}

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
 * Checks local per-question storage for all categories, including kids.
 * (Kids: storage holds only question IDs, never a device identifier — COPPA safe.)
 */
export async function hasBoringFlag(questionId: string): Promise<boolean> {
  return hasBoringFlagCore(questionId, await getStorage());
}

/**
 * Record a boring flag for this question on this device.
 * Returns true on success (new or idempotent); false on network error (retry possible).
 */
export async function flagBoring(questionId: string): Promise<boolean> {
  const kids = isKidsQuestion(questionId);
  const storage = await getStorage();
  const deviceId = !kids && storage ? await getOrCreateBoringDeviceId(storage) : null;
  return flagBoringCore(questionId, storage, deviceId, kids, apiBase(), fetch);
}
