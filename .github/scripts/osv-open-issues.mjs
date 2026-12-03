/**
 * Opens one GitHub issue per package@version for OSV findings >= MEDIUM.
 * - Idempotent: if an issue already exists with no new advisories, skips it.
 * - If new advisories are found for an already-open issue, updates the body
 *   first (to prevent repeat-comment loops on API error) then posts a comment.
 *
 * @param {object} opts
 * @param {object} opts.github   - actions/github-script `github` object
 * @param {object} opts.context  - actions/github-script `context` object
 * @param {Array}  opts.findings - [{name, version, ecosystem, id, sev, summary}]
 * @param {string} [opts.today]  - ISO date override for testing
 */
export async function openOsvIssues({ github, context, findings, today }) {
  if (!findings.length) return;

  const date = today ?? new Date().toISOString().slice(0, 10);

  // Ensure the label exists
  try {
    await github.rest.issues.getLabel({
      owner: context.repo.owner, repo: context.repo.repo, name: 'osv-vulnerability',
    });
  } catch {
    await github.rest.issues.createLabel({
      owner: context.repo.owner, repo: context.repo.repo,
      name: 'osv-vulnerability', color: 'e11d48', description: 'Flagged by OSV-Scanner',
    });
  }

  // Group by package+version — one issue per package, not one per GHSA.
  // Dedup advisory IDs within each group: --recursive surfaces the same package
  // in every lockfile it appears in, repeating advisory IDs for each occurrence.
  const SEV_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  const groups = new Map();
  for (const f of findings) {
    const key = `${f.ecosystem}:${f.name}@${f.version}`;
    if (!groups.has(key)) {
      groups.set(key, { name: f.name, version: f.version, ecosystem: f.ecosystem, maxSev: f.sev, vulns: [] });
    }
    const g = groups.get(key);
    if (g.vulns.some(v => v.id.toLowerCase() === f.id.toLowerCase())) continue;
    g.vulns.push({ id: f.id, sev: f.sev, summary: f.summary || '' });
    if ((SEV_ORDER[f.sev] ?? 99) < (SEV_ORDER[g.maxSev] ?? 99)) {
      g.maxSev = f.sev;
    }
  }

  // Fetch ALL open OSV issues across pages
  const open = await github.paginate(github.rest.issues.listForRepo, {
    owner: context.repo.owner, repo: context.repo.repo,
    state: 'open', labels: 'osv-vulnerability', per_page: 100,
  });
  // Map title → {number, body} for dedup and new-advisory checks
  const openIssuesByTitle = new Map(open.map(i => [i.title, { number: i.number, body: i.body || '' }]));

  for (const [, g] of groups) {
    const title = `OSV: ${g.name}@${g.version} [${g.ecosystem}]`;
    const existing = openIssuesByTitle.get(title);

    if (existing) {
      // Parse osv.dev URLs to extract listed IDs — catches GHSAs, CVEs, PYSEC IDs, etc.
      const listedIds = new Set(
        Array.from(
          existing.body.matchAll(/osv\.dev\/vulnerability\/([^\s)"]+)/gi),
          m => m[1].toLowerCase()
        )
      );
      const newVulns = g.vulns.filter(v => !listedIds.has(v.id.toLowerCase()));

      if (newVulns.length === 0) {
        console.log('Already open (no new advisories):', title);
        continue;
      }

      const newLines = newVulns
        .map(v => `- [${v.id}](https://osv.dev/vulnerability/${v.id}) **${v.sev}**: ${v.summary}`)
        .join('\n');

      // Rebuild the stale header fields: severity and count both change when new
      // advisories arrive. Use g.maxSev (current scan) for severity.
      const mergedCount = listedIds.size + newVulns.length;
      let updatedBody = existing.body
        .replace(/\*\*Highest severity:\*\* \w+/, `**Highest severity:** ${g.maxSev}`)
        .replace(/\*\*Vulnerabilities \(\d+\):\*\*/, `**Vulnerabilities (${mergedCount}):**`);
      updatedBody += '\n' + newLines;

      // Update the body BEFORE posting the comment so that if the comment API call
      // fails, the IDs are already in the body and won't be re-classified as new.
      await github.rest.issues.update({
        owner: context.repo.owner, repo: context.repo.repo,
        issue_number: existing.number,
        body: updatedBody,
      });
      await github.rest.issues.createComment({
        owner: context.repo.owner, repo: context.repo.repo,
        issue_number: existing.number,
        body: `**New advisories found on ${date} (${newVulns.length} new):**\n${newLines}`,
      });
      // Keep the in-memory map current so within-run dedup also sees the new IDs
      openIssuesByTitle.set(title, { number: existing.number, body: updatedBody });
      console.log(`Updated #${existing.number}: ${newVulns.length} new advisory(ies) for ${title}`);
      continue;
    }

    // No open issue — create one
    const vulnLines = g.vulns
      .map(v => `- [${v.id}](https://osv.dev/vulnerability/${v.id}) **${v.sev}**: ${v.summary}`)
      .join('\n');
    const body = [
      `**Package:** \`${g.name}@${g.version}\` (${g.ecosystem})`,
      `**Highest severity:** ${g.maxSev}`,
      `**Vulnerabilities (${g.vulns.length}):**`,
      vulnLines,
      '',
      `*Found by OSV-Scanner on ${date}.*`,
    ].join('\n');
    await github.rest.issues.create({
      owner: context.repo.owner, repo: context.repo.repo,
      title, body, labels: ['osv-vulnerability'],
    });
    console.log('Opened issue:', title);
    openIssuesByTitle.set(title, { number: -1, body }); // prevent dupes within the same run
  }
}
