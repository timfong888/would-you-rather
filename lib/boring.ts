/**
 * Client-side boring-flag API (issue #539).
 * One flag per device per question. For kids questions the dedup is client-side only
 * (COPPA: no persistent device identifier stored on the server).
 */
import { Platform } from 'react-native';
import { SITE_URL } from '@/constants/config';
import { getOrCreateVisitorId } from '@/lib/analytics';
import { isKidsQuestion } from '@/lib/kidsPaths';

const BORING_KEY = 'wyr_boring_v1'; // localStorage: { [questionId]: true }

// In-memory dedup for kids questions — no persistent storage (COPPA).
const kidsFlagged = new Set<string>();

function apiBase(): string {
  return Platform.OS === 'web' && typeof window !== 'undefined' ? '' : SITE_URL;
}

function readFlagged(): Record<string, true> {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return {};
  try {
    const parsed = JSON.parse(localStorage.getItem(BORING_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeFlagged(questionId: string, kids: boolean): void {
  if (kids) {
    kidsFlagged.add(questionId);
    return;
  }
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(BORING_KEY, JSON.stringify({ ...readFlagged(), [questionId]: true }));
  } catch {
    // storage unavailable: dedup falls back to server
  }
}

/** Returns true if this device has already flagged the question as boring. */
export function hasBoringFlag(questionId: string): boolean {
  if (isKidsQuestion(questionId)) return kidsFlagged.has(questionId);
  return !!readFlagged()[questionId];
}

/**
 * Record a boring flag for this question on this device.
 * Returns true when a new flag was counted (201), false when already flagged (200 or already local).
 * Silently swallows network errors (the flag is a low-stakes signal).
 */
export async function flagBoring(questionId: string): Promise<boolean> {
  // Client-side dedup: never send twice from the same device.
  if (hasBoringFlag(questionId)) return false;

  const kids = isKidsQuestion(questionId);
  const visitorId = kids ? undefined : getOrCreateVisitorId().id;

  try {
    const res = await fetch(`${apiBase()}/api/boring`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(kids ? { questionId } : { questionId, visitorId }),
    });
    if (res.ok) {
      // Mark locally so the button stays in its "flagged" state on revisit.
      writeFlagged(questionId, kids);
      const data = await res.json().catch(() => ({}));
      return !!(data as any).counted;
    }
  } catch {
    // network error: treat as not counted, don't mark locally so retry is possible
  }
  return false;
}
