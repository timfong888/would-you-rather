/**
 * Pure routing logic for the Skip button on the game screen.
 * Extracted so it can be unit-tested without a component renderer.
 *
 * Preconditions match the game screen's computed state:
 *   - isLastInCategory: currentIdx >= totalInCategory - 1
 *   - nextQuestion:     the next question in the category, or null
 *   - catId:            the current category ID
 *   - endsFreeSet:      skipping would exhaust the free question set
 *   - nextLocked:       the next question is behind the paywall
 *   - id:               the current question ID
 *   - nextIdx:          index of the next question
 */
export interface SkipContext {
  isLastInCategory: boolean;
  nextQuestion: { id: string } | null;
  catId: string | null | undefined;
  endsFreeSet: boolean;
  nextLocked: boolean;
  id: string;
  nextIdx: number;
}

export type SkipDestination =
  | { type: 'complete'; catId: string; questionId: string }
  | { type: 'unlock'; catId: string }
  | { type: 'next'; questionId: string; catId: string; idx: number }
  | { type: 'browse' };

export function computeSkipDestination(ctx: SkipContext): SkipDestination {
  const { isLastInCategory, nextQuestion, catId, endsFreeSet, nextLocked, id, nextIdx } = ctx;
  if (isLastInCategory && catId) return { type: 'complete', catId, questionId: id };
  if (nextQuestion && catId) {
    if (endsFreeSet) return { type: 'complete', catId, questionId: id };
    if (nextLocked) return { type: 'unlock', catId };
    return { type: 'next', questionId: nextQuestion.id, catId, idx: nextIdx };
  }
  return { type: 'browse' };
}
