/**
 * Client-side boring-flag API (issue #539).
 * One flag per device per question. Kids questions are excluded from boring flags
 * in Phase 1 — COPPA prohibits any persistent or session-scoped storage for kids.
 * Phase 2 must obtain a privacy-reviewed design before enabling kids boring signals.
 */
import { Platform } from 'react-native';
import { SITE_URL } from '@/constants/config';
import { getOrCreateVisitorId } from '@/lib/analytics';
import { isKidsQuestion } from '@/lib/kidsPaths';

const BORING_KEY = 'wyr_boring_v1'; // localStorage: { [questionId]: true }

// In-memory fallback for non-web (native) adults where localStorage is unavailable.
const nativeFlagged = new Set<string>();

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

function writeFlagged(questionId: string): void {
  if (Platform.OS !== 'web' || typeof localStorage === 'undefined') {
    // Native (iOS/Android) or non-web environment: keep the flag in memory so the
    // button shows "Boring — noted" for the rest of the session.
    nativeFlagged.add(questionId);
    return;
  }
  try {
    localStorage.setItem(BORING_KEY, JSON.stringify({ ...readFlagged(), [questionId]: true }));
  } catch {
    nativeFlagged.add(questionId); // localStorage unavailable: in-memory fallback
  }
}

/** Returns true if this device has already flagged the question as boring. */
export function hasBoringFlag(questionId: string): boolean {
  if (nativeFlagged.has(questionId)) return true;
  return !!readFlagged()[questionId];
}

/**
 * Record a boring flag for this question on this device.
 * Returns true when a new flag was counted (201), false when already flagged (200 or already local).
 * Silently swallows network errors (the flag is a low-stakes signal).
 * Kids questions are excluded in Phase 1 (COPPA: no privacy-reviewed dedup mechanism exists yet).
 */
export async function flagBoring(questionId: string): Promise<boolean> {
  if (isKidsQuestion(questionId)) return false;
  // Client-side dedup: never send twice from the same device.
  if (hasBoringFlag(questionId)) return false;

  const { id: visitorId } = getOrCreateVisitorId();

  try {
    const res = await fetch(`${apiBase()}/api/boring`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ questionId, visitorId }),
    });
    if (res.ok) {
      // Mark locally so the button stays in its "flagged" state on revisit.
      writeFlagged(questionId);
      const data = await res.json().catch(() => ({}));
      return !!(data as any).counted;
    }
  } catch {
    // network error: treat as not counted, don't mark locally so retry is possible
  }
  return false;
}
