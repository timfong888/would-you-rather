// Classify a list of changed files to decide whether a TestFlight build is needed.
//
// As a module:
//   import { classify } from './testflight-impact.mjs';
//   const result = classify({ files, project, packageJsonDepChange });
//
// As a script (called from a workflow step):
//   CHANGED_FILES="file1\nfile2" node scripts/testflight-impact.mjs
//   Env: CHANGED_FILES (newline-sep), IMPACT_PROJECT (wyr|neville, default wyr),
//        IMPACT_PKG_DEP (true|false, default false)
//   Writes build/matched/reason to GITHUB_OUTPUT when set; logs JSON otherwise.

import { appendFileSync } from 'node:fs';
import { EOL } from 'node:os';

// Paths that never count toward a build (both projects).
// store/ios holds the App Store listing — it must NOT trigger a build.
const SHARED_EXCLUDES = [
  /^\.github\//,
  /^scripts\//,
  /^tests?\//,        // tests/ or test/
  /^docs?\//,         // docs/ or doc/
  /^\.maestro\//,
  /^store\//,
  /\.md$/i,
  /\.test\.[jt]sx?$/,
  /\/__tests__\//,
];

// WYR: paths inside the app bundle that ship to TestFlight.
const WYR_INCLUDES = [
  /^app\//,
  /^components\//,
  /^constants\//,
  /^contexts\//,
  /^hooks\//,
  /^lib\//,
  /^assets\//,
  /^app\.json$/,
  /^eas\.json$/,
  /^babel\.config\.js$/,
  /^metro\.config\.js$/,
];

/**
 * @typedef {{ build: boolean, matched: string[], reason: string }} ImpactResult
 */

/**
 * Decide whether a list of changed files requires a TestFlight build.
 *
 * @param {object} opts
 * @param {string[]} opts.files - changed file paths relative to repo root
 * @param {'wyr'|'neville'} [opts.project='wyr']
 * @param {boolean} [opts.packageJsonDepChange=false]
 *   Pass true only when the package.json diff contains a dependency/devDependency change.
 *   package.json changes that touch only scripts, description, etc. must NOT build.
 * @returns {ImpactResult}
 */
export function classify({ files, project = 'wyr', packageJsonDepChange = false }) {
  if (!Array.isArray(files) || files.length === 0) {
    return { build: false, matched: [], reason: 'no files changed' };
  }

  // Strip excluded paths first (fast common-case exit for docs/test/workflow-only merges).
  const nonExcluded = files.filter(f => !SHARED_EXCLUDES.some(pat => pat.test(f)));
  if (nonExcluded.length === 0) {
    return { build: false, matched: [], reason: describeExcluded(files) };
  }

  return project === 'neville'
    ? classifyNeville(nonExcluded)
    : classifyWyr(nonExcluded, packageJsonDepChange);
}

function classifyWyr(nonExcluded, packageJsonDepChange) {
  const matched = [];
  for (const f of nonExcluded) {
    if (f === 'package-lock.json') {
      matched.push(f);  // lockfile change always counts
      continue;
    }
    if (f === 'package.json') {
      if (packageJsonDepChange) matched.push(f);
      continue;  // scripts/description/name changes do not build
    }
    if (WYR_INCLUDES.some(pat => pat.test(f))) {
      matched.push(f);
    }
  }

  if (matched.length === 0) {
    const examples = nonExcluded.slice(0, 3).join(', ');
    return { build: false, matched: [], reason: `no WYR app-bundle files in: ${examples}` };
  }
  return { build: true, matched, reason: 'WYR app-bundle files changed' };
}

function classifyNeville(nonExcluded) {
  // Neville server code ships on Vercel and never needs a TestFlight build.
  // Only native/** counts.
  const matched = nonExcluded.filter(f => /^native\//.test(f));
  if (matched.length === 0) {
    const examples = nonExcluded.slice(0, 3).join(', ');
    return { build: false, matched: [], reason: `Neville: no native/ files in: ${examples}` };
  }
  return { build: true, matched, reason: 'Neville native/ files changed' };
}

function describeExcluded(files) {
  const labels = [];
  if (files.some(f => /^\.github\//.test(f))) labels.push('workflow');
  if (files.some(f => /\.md$/i.test(f) || /^docs?\//i.test(f))) labels.push('docs');
  if (files.some(f => /^tests?\//.test(f) || /\.test\.[jt]sx?$/.test(f) || /\/__tests__\//.test(f))) labels.push('tests');
  if (files.some(f => /^store\//.test(f))) labels.push('store listing');
  if (files.some(f => /^scripts\//.test(f))) labels.push('scripts');
  if (files.some(f => /^\.maestro\//.test(f))) labels.push('e2e');
  return `excluded (${labels.join(', ') || 'other'})`;
}

// --- Script entry point ---
// When invoked directly (node scripts/testflight-impact.mjs) rather than imported.
{
  const isMain = (() => {
    try {
      return process.argv[1] && new URL(import.meta.url).pathname === process.argv[1];
    } catch {
      return false;
    }
  })();

  if (isMain) {
    const rawFiles = (process.env.CHANGED_FILES || '')
      .split('\n')
      .map(f => f.trim())
      .filter(Boolean);
    const project = /** @type {'wyr'|'neville'} */ (process.env.IMPACT_PROJECT || 'wyr');
    const packageJsonDepChange = process.env.IMPACT_PKG_DEP === 'true';

    const result = classify({ files: rawFiles, project, packageJsonDepChange });

    const outputFile = process.env.GITHUB_OUTPUT;
    if (outputFile) {
      appendFileSync(outputFile, `build=${result.build}${EOL}`);
      appendFileSync(outputFile, `matched=${result.matched.join(',')}${EOL}`);
      appendFileSync(outputFile, `reason=${result.reason}${EOL}`);
    } else {
      process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    }
  }
}
