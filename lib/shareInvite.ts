/**
 * The message that goes with a shared question (#229, #521). The link unfurls into a card that
 * already shows the question, so the message body is a short hook; it never says what the sharer
 * picked (the pick travels in the link, see lib/matchShare.ts).
 *
 * Two variants (#521):
 *   SHARE_PROMPT_PICK – after the sender answered; same words as og:title (SHARE_TITLE in sharePage.js,
 *                       which is the canonical definition — imported here to keep one source).
 *   SHARE_PROMPT_ASK  – before the sender answered (a "you go first" share).
 * Kids routes use a fixed kid-safe line regardless.
 */
import { SHARE_TITLE } from './sharePage';
export const SHARE_PROMPT_PICK = SHARE_TITLE;
export const SHARE_PROMPT_ASK = 'A or B? Tap to answer.';

/** Keeps Kids & Family share text kid-safe and unchanged. */
export function sharePrompt(kids: boolean, hasPick: boolean): string {
  if (kids) return 'Which would you pick?';
  return hasPick ? SHARE_PROMPT_PICK : SHARE_PROMPT_ASK;
}

/** @deprecated Kept for the few surfaces that always share before answering. Use sharePrompt() for new code. */
export const SHARE_PROMPT = SHARE_PROMPT_ASK;
