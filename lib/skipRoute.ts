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
  /** Whether the next locked tranche is currently purchasable. When false, /unlock redirects back to the category — route to browse instead. */
  sellable: boolean;
  id: string;
  nextIdx: number;
}

export type SkipDestination =
  | { type: 'complete'; catId: string; questionId: string }
  | { type: 'unlock'; catId: string }
  | { type: 'next'; questionId: string; catId: string; idx: number }
  | { type: 'categories'; catId: string }
  | { type: 'browse' };

export function computeSkipDestination(ctx: SkipContext): SkipDestination {
  const { isLastInCategory, nextQuestion, catId, endsFreeSet, nextLocked, sellable, id, nextIdx } = ctx;
  if (isLastInCategory && catId) return { type: 'complete', catId, questionId: id };
  if (nextQuestion && catId) {
    if (endsFreeSet) return { type: 'complete', catId, questionId: id };
    // Only route to unlock when there is something to sell; otherwise the unlock page
    // immediately redirects back to the category, creating a loop (parity with PR #553 pill fix).
    // When !sellable, mirror handleNext: go to /categories/<catId> (not browseHrefFor which returns / or /kids).
    if (nextLocked) return sellable ? { type: 'unlock', catId } : { type: 'categories', catId };
    return { type: 'next', questionId: nextQuestion.id, catId, idx: nextIdx };
  }
  return { type: 'browse' };
}

/**
 * Executes skip navigation: computes the destination then calls push.
 * Extracted so it can be unit-tested without a component renderer.
 *
 * @param ctx      - Current question state
 * @param push     - router.push or any (url: string) => void mock
 * @param browseFn - browseHrefFor, used as the fallback for type:'browse'
 */
export function navigateForSkip(
  ctx: SkipContext,
  push: (url: string) => void,
  browseFn: (catId: string | null | undefined) => string,
): void {
  const dest = computeSkipDestination(ctx);
  if (dest.type === 'complete') { push(`/complete/${dest.catId}?q=${dest.questionId}`); return; }
  if (dest.type === 'unlock') { push(`/unlock/${dest.catId}`); return; }
  if (dest.type === 'next') { push(`/game/${dest.questionId}?cat=${dest.catId}&idx=${dest.idx}`); return; }
  if (dest.type === 'categories') { push(`/categories/${dest.catId}`); return; }
  push(browseFn(ctx.catId));
}
