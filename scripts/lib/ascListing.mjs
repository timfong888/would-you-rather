// Pure diff helper: compare live App Store Connect listing data against store/ios/listing-final.json.
// No side effects; importable for testing.

export const APP_INFO_FIELDS = ['name', 'subtitle', 'privacyPolicyUrl'];
export const VERSION_FIELDS = ['description', 'keywords', 'promotionalText', 'supportUrl', 'marketingUrl', 'whatsNew'];

/**
 * @param {string} field
 * @param {string|null|undefined} liveVal
 * @param {string|null|undefined} repoVal
 * @returns {{ field: string, chars: number, status: 'match'|'differs'|'empty in Apple', liveValue: string|null }}
 */
export function diffField(field, liveVal, repoVal) {
  const live = liveVal ?? '';
  const repo = repoVal ?? '';
  const chars = live.length;
  let status;
  if (!live) status = 'empty in Apple';
  else if (live === repo) status = 'match';
  else status = 'differs';
  const showLive = status === 'differs' || repo === '';
  return { field, chars, status, liveValue: showLive ? live : null };
}

/**
 * @param {{ appInfo: Record<string,string>, version: Record<string,string> }} live
 * @param {{ appInfo?: Record<string,string>, version?: Record<string,string> }} repo
 * @returns {Array<ReturnType<typeof diffField>>}
 */
export function diffListing(live, repo) {
  const rows = [];
  for (const f of APP_INFO_FIELDS) {
    rows.push(diffField(f, live.appInfo?.[f], repo.appInfo?.[f]));
  }
  rows.push(diffField('copyright', live.version?.copyright, repo.version?.copyright));
  for (const f of VERSION_FIELDS) {
    rows.push(diffField(f, live.version?.[f], repo.version?.[f]));
  }
  return rows;
}

/**
 * @param {Array<ReturnType<typeof diffField>>} rows
 * @returns {string}
 */
export function printDiff(rows) {
  const TRUNC = 120;
  return rows.map(({ field, chars, status, liveValue }) => {
    const parts = [`${field.padEnd(20)} chars=${String(chars).padStart(4)}  [${status}]`];
    if (liveValue !== null) {
      const truncated = liveValue.length > TRUNC ? `${liveValue.slice(0, TRUNC)}…` : liveValue;
      parts.push(`  live=${JSON.stringify(truncated)}`);
    }
    return parts.join('');
  }).join('\n');
}
