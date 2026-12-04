/** Returns the message shown in Settings after a restore attempt. */
export function restoreResultMessage(active: string[]): string {
  if (active.length > 0) return `Restored ${active.length} purchase(s)`;
  return 'Nothing to restore';
}
