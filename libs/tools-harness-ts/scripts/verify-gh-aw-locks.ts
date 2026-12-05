#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { verifyGhAwPair, verifyWorkflowDirectoryPairs } from './gh-aw-locks';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const WORKFLOWS_DIR = join(REPO_ROOT, '.github/workflows');

function resolveGhAwBinary():
  | { readonly cmd: string; readonly prefix: readonly string[] }
  | undefined {
  const extBin = join(homedir(), '.local/share/gh/extensions/gh-aw/gh-aw');
  if (existsSync(extBin)) return { cmd: extBin, prefix: [] };
  const probe = spawnSync('gh', ['aw', 'version'], { encoding: 'utf8' });
  if (probe.status === 0) return { cmd: 'gh', prefix: ['aw'] };
  return undefined;
}

function hashFrontmatterWithCli(
  cli: { readonly cmd: string; readonly prefix: readonly string[] },
  relativePath: string
): string | undefined {
  const result = spawnSync(
    cli.cmd,
    [...cli.prefix, 'hash-frontmatter', relativePath],
    { cwd: REPO_ROOT, encoding: 'utf8' }
  );
  if (result.status !== 0) return undefined;
  const hash = result.stdout.trim();
  return /^[0-9a-f]{64}$/.test(hash) ? hash : undefined;
}

export type GhAwCheckResult = {
  readonly errors: readonly string[];
  readonly workflowCount: number;
  readonly checkedWithCli: boolean;
};

export function collectGhAwLockErrors(
  requireCli = false,
  workflowsDir = WORKFLOWS_DIR
): GhAwCheckResult {
  const entries = readdirSync(workflowsDir).sort();
  const errors = [...verifyWorkflowDirectoryPairs(entries)];
  const cli = resolveGhAwBinary();
  if (requireCli && cli === undefined) {
    errors.push('gh-aw CLI is required (--require-gh-aw) but was not found');
  }
  const names = entries
    .filter((entry) => entry.endsWith('.md'))
    .map((entry) => entry.slice(0, -3));
  for (const name of names) {
    const mdPath = join(workflowsDir, `${name}.md`);
    const lockPath = join(workflowsDir, `${name}.lock.yml`);
    if (!existsSync(lockPath)) continue;
    const computedFrontmatterHash =
      cli === undefined
        ? undefined
        : hashFrontmatterWithCli(cli, `.github/workflows/${name}.md`);
    const pair = {
      name,
      markdown: readFileSync(mdPath, 'utf8'),
      lockYaml: readFileSync(lockPath, 'utf8'),
      ...(computedFrontmatterHash === undefined
        ? {}
        : { computedFrontmatterHash }),
    };
    errors.push(...verifyGhAwPair(pair));
  }
  return {
    errors,
    workflowCount: names.length,
    checkedWithCli: cli !== undefined,
  };
}

function main(): number {
  const requireCli = process.argv.includes('--require-gh-aw');
  const { errors, workflowCount, checkedWithCli } =
    collectGhAwLockErrors(requireCli);
  if (errors.length === 0) {
    process.stdout.write(
      `gh-aw lockfiles verified (${String(workflowCount)} workflow(s)${checkedWithCli ? ', frontmatter hashes checked via gh-aw' : ''}).\n`
    );
    return 0;
  }
  for (const error of errors) console.error(`verify-gh-aw-locks: ${error}`);
  return 1;
}

if (import.meta.main) {
  process.exit(main());
}
