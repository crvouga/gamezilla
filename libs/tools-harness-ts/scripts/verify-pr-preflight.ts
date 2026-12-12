#!/usr/bin/env bun
// @io-wall-ok process environment filesystem
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findNamingViolations } from '../naming/naming-rules';
import { isWatchedGovernanceFile } from './governance-violations';
import { syncAgentCommands, trackedPaths } from './sync-agent-commands';
import { syncAgentMcp } from './sync-agent-mcp';
import { agentScopeViolations, parseLabelList } from './verify-agent-pr-scope';

const ROOT = join(import.meta.dirname, '../../..');

const SKIP_CI_PATTERN =
  /\[(skip ci|ci skip|no ci|skip actions|actions skip)\]|^\s*skip-checks\s*:\s*true\b/im;

export type CommitEntry = {
  readonly sha: string;
  readonly message: string;
};

export function findSkipCiDirective(text: string): string | null {
  const match = SKIP_CI_PATTERN.exec(text);
  return match === null ? null : match[0].trim();
}

export function skipCiViolations(input: {
  readonly commits: readonly CommitEntry[];
  readonly title?: string | undefined;
  readonly body?: string | undefined;
}): readonly string[] {
  const sources: readonly (readonly [string, string | undefined])[] = [
    ['PR title', input.title],
    ['PR body', input.body],
    ...input.commits.map((commit): readonly [string, string] => [
      `commit ${commit.sha.slice(0, 7)}`,
      commit.message,
    ]),
  ];
  const errors: string[] = [];
  for (const [label, text] of sources) {
    if (text === undefined || text.length === 0) continue;
    const hit = findSkipCiDirective(text);
    if (hit !== null) {
      errors.push(
        `verify-pr-preflight: ${label} contains CI-skip directive "${hit}"`
      );
    }
  }
  return errors;
}

export function readRangeCommits(
  base: string | undefined,
  head: string | undefined,
  root: string
): readonly CommitEntry[] {
  if (!base || !head) return [];
  const log = spawnSync(
    'git',
    ['log', '--format=%H%x1f%B%x1e', `${base}..${head}`],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  if (log.status !== 0) {
    throw new Error(`git log ${base}..${head} failed: ${log.stderr}`);
  }
  const entries: CommitEntry[] = [];
  for (const record of log.stdout.split('\u001e')) {
    if (record.trim().length === 0) continue;
    const [sha = '', message = ''] = record.split('\u001f');
    if (sha.trim().length > 0) entries.push({ sha: sha.trim(), message });
  }
  return entries;
}

export type ChangedFiles = {
  readonly allChanged: readonly string[];
  readonly amtChanged: readonly string[];
};

export function parseChangedFiles(nameStatusZ: string): ChangedFiles {
  const fields = nameStatusZ.split('\0');
  const allChanged: string[] = [];
  const amtChanged: string[] = [];
  for (let index = 0; index < fields.length - 1; index += 2) {
    const status = fields[index] ?? '';
    const path = fields[index + 1] ?? '';
    if (path.length === 0) continue;
    allChanged.push(path);
    if (status === 'A' || status === 'M' || status === 'T') {
      amtChanged.push(path);
    }
  }
  return { allChanged, amtChanged };
}

function untrackedPaths(root: string): readonly string[] {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  if (listed.status !== 0) return [];
  return listed.stdout.split('\0').filter((path) => path.length > 0);
}

export function readChangedFiles(
  base: string | undefined,
  head: string | undefined,
  root: string
): ChangedFiles {
  if (base && head) {
    const diff = spawnSync(
      'git',
      [
        'diff',
        '--no-renames',
        '--name-status',
        '-z',
        '--diff-filter=AMTD',
        `${base}...${head}`,
        '--',
        '.',
      ],
      { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    );
    if (diff.status !== 0) {
      throw new Error(`git diff ${base}...${head} failed: ${diff.stderr}`);
    }
    return parseChangedFiles(diff.stdout);
  }
  const localDiff = spawnSync(
    'git',
    [
      'diff',
      '--no-renames',
      '--name-status',
      '-z',
      '--diff-filter=AMTD',
      'HEAD',
      '--',
      '.',
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  const parsed =
    localDiff.status === 0
      ? parseChangedFiles(localDiff.stdout)
      : { allChanged: [], amtChanged: [] };
  const untracked = untrackedPaths(root);
  return {
    allChanged: [...new Set([...parsed.allChanged, ...untracked])],
    amtChanged: [...new Set([...parsed.amtChanged, ...untracked])],
  };
}

function formatNamingErrors(paths: readonly string[]): readonly string[] {
  return findNamingViolations(paths).map((v) => {
    const parent = v.path.includes('/')
      ? v.path.slice(0, v.path.lastIndexOf('/') + 1)
      : '';
    return `[lint:naming] ${v.kind} ${v.path} -> ${parent}${v.suggested}`;
  });
}

export type BrandCollector = (
  paths: readonly string[],
  identityJson: string | undefined
) => Promise<readonly string[]>;

async function defaultBrandErrors(
  paths: readonly string[],
  identityJson: string | undefined
): Promise<readonly string[]> {
  const { collectBrandPolicyErrors } = await import('./verify-brand-policy');
  return collectBrandPolicyErrors(paths, identityJson).errors;
}

export async function nonDocsErrors(
  amtChanged: readonly string[],
  identityJson: string | undefined,
  collectBrand: BrandCollector = defaultBrandErrors,
  root = ROOT
): Promise<readonly string[]> {
  if (amtChanged.length === 0) return [];
  const { sourceCommentViolationsForPaths } = await import(
    './verify-source-comments'
  );
  const brandErrors = await collectBrand(amtChanged, identityJson);
  const comments = sourceCommentViolationsForPaths(amtChanged, root);
  return [...brandErrors, ...comments];
}

async function regressionErrors(
  paths: readonly string[]
): Promise<readonly string[]> {
  if (!paths.some((path) => /\.(?:tsx?|feature|json)$/.test(path))) return [];
  const { changedRegressionErrors } = await import('./changed-regressions');
  return changedRegressionErrors(ROOT, paths);
}

async function userTextErrors(
  tracked: readonly string[]
): Promise<readonly string[]> {
  const { userTextViolationsForPaths } = await import('./user-text-contract');
  return userTextViolationsForPaths(tracked, ROOT);
}

export function isDocsOnly(paths: readonly string[]): boolean {
  return (
    paths.length > 0 &&
    paths.every((path) =>
      [
        'README.md',
        'CONTRIBUTING.md',
        'SECURITY.md',
        'THIRD_PARTY_NOTICES.md',
      ].includes(path)
    )
  );
}

function governanceTexts(
  paths: readonly string[]
): Readonly<Record<string, string | null>> {
  const texts: Record<string, string | null> = {};
  for (const path of paths) {
    if (!isWatchedGovernanceFile(path)) continue;
    const absolute = join(ROOT, path);
    texts[path] = existsSync(absolute) ? readFileSync(absolute, 'utf8') : null;
  }
  return texts;
}

function scopeErrors(
  docsOnly: boolean,
  base: string | undefined,
  head: string | undefined,
  changed: ChangedFiles
): readonly string[] {
  if (!docsOnly || !base || !head || isDocsOnly(changed.allChanged)) return [];
  return [
    'verify-pr-preflight: documentation shortcut disagrees with the checked-out PR range',
  ];
}

export async function runPrPreflight(): Promise<number> {
  const docsOnly =
    process.argv.includes('--docs-only') || process.env['DOCS_ONLY'] === 'true';
  const tracked = trackedPaths(ROOT);
  if (tracked === undefined) {
    console.error('verify-pr-preflight: git ls-files failed');
    return 1;
  }
  const base = process.env['PR_BASE']?.trim();
  const head = process.env['PR_HEAD']?.trim();
  const changed = readChangedFiles(base, head, ROOT);
  const allErrors = [
    ...scopeErrors(docsOnly, base, head, changed),
    ...syncAgentCommands(true, tracked).errors,
    ...syncAgentMcp(true),
    ...formatNamingErrors(tracked),
    ...agentScopeViolations({
      actor: process.env['PR_AUTHOR'] ?? '',
      labels: parseLabelList(process.env['PR_LABELS']),
      changedPaths: changed.allChanged,
      files: governanceTexts(changed.allChanged),
    }),
    ...skipCiViolations({
      commits: readRangeCommits(base, head, ROOT),
      title: process.env['PR_TITLE'],
      body: process.env['PR_BODY'],
    }),
    ...(docsOnly
      ? []
      : await nonDocsErrors(
          changed.amtChanged,
          process.env['PRODUCT_IDENTITY_JSON'] ||
            process.env['VERIFY_BRAND_IDENTITY_JSON']
        )),
    ...(docsOnly ? [] : await regressionErrors(changed.allChanged)),
    ...(docsOnly ? [] : await userTextErrors(tracked)),
  ];
  if (allErrors.length > 0) {
    for (const err of allErrors) console.error(err);
    return 1;
  }
  process.stdout.write(
    `verify-pr-preflight: ok (${String(tracked.length)} tracked files, ${String(changed.amtChanged.length)} changed non-deleted files, docsOnly=${String(docsOnly)})\n`
  );
  return 0;
}

if (import.meta.main) {
  process.exit(await runPrPreflight());
}
