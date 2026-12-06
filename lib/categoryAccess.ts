/**
 * Shared access-state helpers for the home badge and category header (#436).
 * Both screens call these so they can never disagree.
 */
import type { Access, CategoryDef } from '../constants/questions';
import { getFreeQuestionCount, getNextTranche, getTranches, getCategoryQuestions, isQuestionLocked, isTrancheSellable } from '../constants/questions';
import { COPY } from '../constants/copy';

export type CategoryUnlockKind = 'freeOnly' | 'unlocked' | 'fullyUnlocked';

/** The entitlement-driven state shown on category lists and featured cards. */
export interface CategoryUnlockSummary {
  kind: CategoryUnlockKind;
  /** Questions currently available to play, including the free questions. */
  openCount: number;
  totalCount: number;
  /** True when another locked tranche is not currently for sale. */
  moreComing: boolean;
}

/**
 * List-friendly unlock state. Uses the same `isQuestionLocked` gate as the
 * game, so a live entitlement update changes the count on the next render.
 */
export function categoryUnlockSummary(access: Access, category: CategoryDef): CategoryUnlockSummary {
  const questions = getCategoryQuestions(category.id);
  const openCount = questions.filter((_, index) => !isQuestionLocked(category, index, access)).length;
  const next = getNextTranche(category, access);
  if (next === undefined) {
    return { kind: 'fullyUnlocked', openCount, totalCount: questions.length, moreComing: false };
  }
  if (access === false || (access instanceof Set && access.size === 0)) {
    return { kind: 'freeOnly', openCount, totalCount: questions.length, moreComing: !isTrancheSellable(category) || next.k > 1 };
  }
  return { kind: 'unlocked', openCount, totalCount: questions.length, moreComing: !isTrancheSellable(category) || next.k > 1 };
}

/** Coarse access state for a single category, used to drive badge copy and style. */
export type HomeBadgeKind = 'locked' | 'unlocked' | 'fullyUnlocked';

export interface HomeBadgeSummary {
  kind: HomeBadgeKind;
  /** Short pill text for the home row (e.g. "Q6-20 OPEN"). */
  text: string;
  /** Fuller text for the category hero banner. Equal to `text` for locked/fullyUnlocked. */
  bannerText: string;
  /** Range of open paid questions, e.g. "Q6-20". Null when locked or fully unlocked. */
  openRange: string | null;
}

/**
 * Returns the badge text and state for a category given the player's current access.
 *
 * - `locked`        → pill "N FREE",  banner "N FREE"
 * - `unlocked`      → pill "Q6-20 OPEN",  banner "🔓 Q6-20 OPEN · 👑 20 more to unlock"
 * - `fullyUnlocked` → pill "UNLOCKED", banner "UNLOCKED"
 *
 * Both the home list and the category hero call this, so they always agree on the
 * open range and cannot independently derive different text.
 */
export function homeBadgeSummary(access: Access, category: CategoryDef): HomeBadgeSummary {
  if (access === false || (access instanceof Set && access.size === 0)) {
    const pill = COPY.freePill(getFreeQuestionCount(category));
    return { kind: 'locked', text: pill, bannerText: pill, openRange: null };
  }
  if (access === true || getNextTranche(category, access) === undefined) {
    const allTranches = getTranches(category);
    if (allTranches.length === 0) {
      return { kind: 'fullyUnlocked', text: COPY.unlockedPill, bannerText: COPY.unlockedPill, openRange: null };
    }
    const openRange = `Q${allTranches[0].first}-${allTranches[allTranches.length - 1].last}`;
    return {
      kind: 'fullyUnlocked',
      text: COPY.openRangePill(openRange),
      bannerText: COPY.fullyUnlockedBanner(openRange),
      openRange,
    };
  }
  // Partial unlock: derive the open range from the owned tranches.
  const tranches = getTranches(category);
  const ownedTranches = tranches.filter((t) => access instanceof Set && access.has(t.k));
  // Build a range string from the owned tranches (sorted by position).
  let openRange: string | null = null;
  if (ownedTranches.length > 0) {
    const rangeStr = ownedTranches
      .map((t) => `Q${t.first}-${t.last}`)
      .join(' · ');
    openRange = rangeStr;
  }
  const questions = getCategoryQuestions(category.id);
  const stillLocked = questions.filter((_, i) => isQuestionLocked(category, i, access)).length;
  const text = openRange ? COPY.openRangePill(openRange) : COPY.freePill(getFreeQuestionCount(category));
  const bannerText = openRange ? COPY.openRangeBanner(openRange, stillLocked) : text;
  return { kind: 'unlocked', text, bannerText, openRange };
}

/**
 * The route that opens the unlock screen for a category.
 * Both the trialBanner Pressable and the bottom unlock button call this (#438).
 */
export function openUnlockRoute(categoryId: string): string {
  return `/unlock/${categoryId}`;
}
