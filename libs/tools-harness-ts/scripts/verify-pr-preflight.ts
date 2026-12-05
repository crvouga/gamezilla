#!/usr/bin/env bun
// @io-wall-ok process environment
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { findNamingViolations } from '../naming/naming-rules';
import { syncAgentCommands, trackedPaths } from './sync-agent-commands';
import { syncAgentMcp } from './sync-agent-mcp';
import { agentScopeViolations, parseLabelList } from './verify-agent-pr-scope';
import { collectGhAwLockErrors } from './verify-gh-aw-locks';

const ROOT = join(import.meta.dirname, '../../..');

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

export async function runPrPreflight(): Promise<number> {
  const docsOnly =
    process.argv.includes('--docs-only') || process.env['DOCS_ONLY'] === 'true';
  const requireGhAw = process.argv.includes('--require-gh-aw');
  const tracked = trackedPaths(ROOT);
  if (tracked === undefined) {
    console.error('verify-pr-preflight: git ls-files failed');
    return 1;
  }
  const { errors: textErrors } = syncAgentCommands(true, tracked);
  const mcpDrift = syncAgentMcp(true);
  const ghAw = collectGhAwLockErrors(requireGhAw);
  const namingErrors = formatNamingErrors(tracked);
  const changed = readChangedFiles(
    process.env['PR_BASE']?.trim(),
    process.env['PR_HEAD']?.trim(),
    ROOT
  );
  const scopeErrors = agentScopeViolations({
    actor: process.env['PR_AUTHOR'] ?? '',
    labels: parseLabelList(process.env['PR_LABELS']),
    changedPaths: changed.allChanged,
  });
  const contentErrors = docsOnly
    ? []
    : await nonDocsErrors(
        changed.amtChanged,
        process.env['PRODUCT_IDENTITY_JSON'] ||
          process.env['VERIFY_BRAND_IDENTITY_JSON']
      );
  const allErrors = [
    ...textErrors,
    ...mcpDrift,
    ...ghAw.errors,
    ...namingErrors,
    ...scopeErrors,
    ...contentErrors,
  ];
  if (allErrors.length > 0) {
    for (const err of allErrors) console.error(err);
    return 1;
  }
  process.stdout.write(
    `verify-pr-preflight: ok (${String(tracked.length)} tracked files, ${String(changed.amtChanged.length)} changed non-deleted files, ${String(ghAw.workflowCount)} gh-aw workflows, docsOnly=${String(docsOnly)})\n`
  );
  return 0;
}

if (import.meta.main) {
  process.exit(await runPrPreflight());
}
