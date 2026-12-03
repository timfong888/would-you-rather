/**
 * Opens one GitHub issue per package@version for OSV findings >= MEDIUM.
 * Idempotent: if an issue for that package@version already exists (open), skips it.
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

  // Group by package+version — one issue per package, not one per GHSA
  const SEV_ORDER = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  const groups = new Map();
  for (const f of findings) {
    const key = `${f.ecosystem}:${f.name}@${f.version}`;
    if (!groups.has(key)) {
      groups.set(key, { name: f.name, version: f.version, ecosystem: f.ecosystem, maxSev: f.sev, vulns: [] });
    }
    const g = groups.get(key);
    g.vulns.push({ id: f.id, sev: f.sev, summary: f.summary || '' });
    if ((SEV_ORDER[f.sev] ?? 99) < (SEV_ORDER[g.maxSev] ?? 99)) {
      g.maxSev = f.sev;
    }
  }

  // Fetch open OSV issues once — dedup by deterministic title
  const { data: open } = await github.rest.issues.listForRepo({
    owner: context.repo.owner, repo: context.repo.repo,
    state: 'open', labels: 'osv-vulnerability', per_page: 100,
  });
  const openTitles = new Set(open.map(i => i.title));

  for (const [, g] of groups) {
    // Deterministic title: stable across re-runs; identifies exactly one package@version
    const title = `OSV: ${g.name}@${g.version} [${g.ecosystem}]`;
    if (openTitles.has(title)) {
      console.log('Already open:', title);
      continue;
    }
    const vulnLines = g.vulns
      .map(v => `- [${v.id}](https://osv.dev/vulnerability/${v.id}) **${v.sev}**: ${v.summary}`)
      .join('\n');
    await github.rest.issues.create({
      owner: context.repo.owner, repo: context.repo.repo,
      title,
      body: [
        `**Package:** \`${g.name}@${g.version}\` (${g.ecosystem})`,
        `**Highest severity:** ${g.maxSev}`,
        `**Vulnerabilities (${g.vulns.length}):**`,
        vulnLines,
        '',
        `*Found by OSV-Scanner on ${date}.*`,
      ].join('\n'),
      labels: ['osv-vulnerability'],
    });
    console.log('Opened issue:', title);
    openTitles.add(title); // prevent dupes within the same run if listForRepo is paginated oddly
  }
}
