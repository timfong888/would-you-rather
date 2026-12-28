// WYR-55: Would You Rather adopts the shared story verification contract.
// https://github.com/timfong888/would-you-rather/issues/563
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const read = (file: string) => readFileSync(file, 'utf8');
const stories = () => readdirSync('verification').filter((f) => /^verify-.*\.sh$/.test(f));
const job = (name: string) =>
  read('.github/workflows/unit.yml').split(/\n(?= {2}[\w-]+:\n)/).find((block) => block.startsWith(`  ${name}:\n`)) ?? '';

const temps: string[] = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function scratchRepo() {
  const repo = mkdtempSync(join(tmpdir(), 'wyr55-'));
  temps.push(repo);
  mkdirSync(join(repo, 'verification'));
  return repo;
}
const run = (repo: string) => spawnSync('bash', [join(process.cwd(), 'scripts/run-verifications.sh'), repo], { encoding: 'utf8' });

test('WYR-55 C1: existing verification commands are inventoried and mapped to story scripts that name real files', () => {
  const doc = read('docs/verification.md');
  const { scripts } = JSON.parse(read('package.json'));
  for (const name of Object.keys(scripts).filter((s) => /^(test|verify)\b/.test(s))) assert.ok(doc.includes(`npm ${name === 'test' ? 'test' : `run ${name}`}`), name);
  assert.ok(stories().length > 0);
  for (const script of stories()) {
    assert.ok(doc.includes(`\`${script}\``), `${script} has no row in docs/verification.md`);
    for (const file of read(`verification/${script}`).match(/(?:tests|scripts)\/[\w./-]+\.(?:tsx?|json)/g) ?? []) assert.ok(existsSync(file), `${script}: ${file}`);
  }
});

test('WYR-55 C2: the shared runner runs a deterministic story script', () => {
  const repo = scratchRepo();
  for (const entry of ['package.json', 'node_modules', 'scripts', 'lib', 'constants', 'tsconfig.json']) symlinkSync(join(process.cwd(), entry), join(repo, entry));
  cpSync('verification/verify-attribution.sh', join(repo, 'verification/verify-attribution.sh'));
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /passed verify-attribution\.sh/);
});

test('WYR-55 C3: CI runs the runner in its own job and keeps the existing checks', () => {
  assert.match(job('verification'), /run: bash scripts\/run-verifications\.sh \.\n/);
  for (const [name, command] of [
    ['unit', 'npm test'],
    ['unit', 'node scripts/check-tsc-baseline.mjs'],
    ['osv-script', 'node .github/scripts/osv-open-issues.test.mjs'],
    ['verify-data', 'npm run verify:data'],
    ['ignore-cmd', 'node scripts/test-ignore-command.mjs'],
  ]) assert.ok(job(name).includes(`run: ${command}\n`), `${name}: ${command}`);
});

test('WYR-55 C4: one failing story script fails the CI step; a passing suite passes it', () => {
  const repo = scratchRepo();
  writeFileSync(join(repo, 'verification/verify-a.sh'), 'exit 0\n');
  writeFileSync(join(repo, 'verification/verify-c.sh'), 'exit 0\n');
  assert.equal(run(repo).status, 0);
  writeFileSync(join(repo, 'verification/verify-b.sh'), 'exit 3\n');
  const failed = run(repo);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /failed verify-b\.sh \(exit/);
  assert.match(failed.stdout, /passed verify-c\.sh/);
  assert.ok(job('verification'), 'no verification job');
  assert.doesNotMatch(job('verification'), /continue-on-error|\|\| true|\n {4}if:/);
});
