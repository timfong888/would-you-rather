/**
 * Shared access-state helpers for the home badge and category header (#436).
 * Both screens call these so they can never disagree.
 */
import type { Access, CategoryDef } from '../constants/questions';
import { getFreeQuestionCount, getNextTranche, getCategoryQuestions, isQuestionLocked } from '../constants/questions';
import { COPY } from '../constants/copy';

/** Coarse access state for a single category, used to drive badge copy and style. */
export type HomeBadgeKind = 'locked' | 'unlocked' | 'fullyUnlocked';

export interface HomeBadgeSummary {
  kind: HomeBadgeKind;
  /** Short badge text for the home row and category header. */
  text: string;
}

/**
 * Returns the badge text and state for a category given the player's current access.
 *
 * - `locked` (access false or empty Set)   → "N FREE"
 * - `unlocked` (at least one tranche open, more remain) → "UNLOCKED"
 * - `fullyUnlocked` (owner access, or all tranches owned) → "UNLOCKED"
 *
 * Both the home list and the category hero call this, so they always agree.
 */
export function homeBadgeSummary(access: Access, category: CategoryDef): HomeBadgeSummary {
  if (access === false || (access instanceof Set && access.size === 0)) {
    return { kind: 'locked', text: COPY.freePill(getFreeQuestionCount(category)) };
  }
  if (access === true || getNextTranche(category, access) === undefined) {
    return { kind: 'fullyUnlocked', text: COPY.unlockedPill };
  }
  // Partial unlock: compute remaining locked count so both screens show the same text.
  const questions = getCategoryQuestions(category.id);
  const stillLocked = questions.filter((_, i) => isQuestionLocked(category, i, access)).length;
  return { kind: 'unlocked', text: COPY.partialUnlockBanner(stillLocked) };
}

/**
 * The route that opens the unlock screen for a category.
 * Both the trialBanner Pressable and the bottom unlock button call this (#438).
 */
export function openUnlockRoute(categoryId: string): string {
  return `/unlock/${categoryId}`;
}
