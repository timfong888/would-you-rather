import { PARENTAL_GATE_CATEGORIES } from '@/constants/questions';

/** Returns the message shown in Settings after a restore attempt. */
export function restoreResultMessage(active: string[]): string {
  if (active.length > 0) return `Restored ${active.length} purchase(s)`;
  return 'Nothing to restore';
}

/**
 * True when the parental gate must be passed before restore runs in Settings.
 * Restore can unlock kids/family content, so it requires the gate whenever
 * any gated category exists — matching the guard on app/unlock/[id].tsx.
 */
export function restoreRequiresGate(): boolean {
  return PARENTAL_GATE_CATEGORIES.length > 0;
}
