#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  debtGrowth,
  isP10Source,
  measureP10,
  type P10Debt,
  type P10Source,
  parseP10Debt,
} from './p10-lint';
import { P10_BURN_DOWN_RULES, P10_DEBT_FILE } from './p10-policy';
import {
  P10_REPO_ROOT,
  readP10Sources,
  thirdPartyPrefixes,
} from './p10-sources';

const REPO_ROOT = P10_REPO_ROOT;
const TIERS = /^(apps|libs|pkgs)\/[^/]+\//;

function ownerOf(path: string): string {
  const match = TIERS.exec(path);
  return match === null ? '' : match[0].slice(0, -1);
}

function debtLocation(owner: string): string {
  return owner === '' ? P10_DEBT_FILE : `${owner}/${P10_DEBT_FILE}`;
}

function readDebt(owner: string): P10Debt {
  const path = join(REPO_ROOT, debtLocation(owner));
  return existsSync(path) ? parseP10Debt(readFileSync(path, 'utf8')) : {};
}

function burnDownOnly(measured: P10Debt): P10Debt {
  const kept: Record<string, Record<string, number>> = {};
  for (const rule of P10_BURN_DOWN_RULES) {
    const files = measured[rule];
    if (files !== undefined) kept[rule] = { ...files };
  }
  return kept;
}

function sorted(debt: P10Debt): P10Debt {
  const ordered: Record<string, Record<string, number>> = {};
  for (const rule of Object.keys(debt).sort()) {
    const files = debt[rule] ?? {};
    ordered[rule] = Object.fromEntries(
      Object.keys(files)
        .sort()
        .map((file) => [file, files[file] ?? 0])
    );
  }
  return ordered;
}

function write(owner: string, debt: P10Debt): void {
  const path = join(REPO_ROOT, debtLocation(owner));
  if (Object.keys(debt).length === 0) rmSync(path, { force: true });
  else writeFileSync(path, `${JSON.stringify(sorted(debt), null, 2)}\n`);
}

function run(adopt: boolean): number {
  const failures: string[] = [];
  const excluded = thirdPartyPrefixes(REPO_ROOT);
  const owners = new Map<string, P10Source[]>();
  for (const source of readP10Sources(REPO_ROOT)) {
    if (!isP10Source(source.path, excluded)) continue;
    const owner = ownerOf(source.path);
    owners.set(owner, [...(owners.get(owner) ?? []), source]);
  }
  for (const [owner, sources] of owners) {
    const next = burnDownOnly(measureP10(sources, undefined, excluded));
    if (!adopt) failures.push(...debtGrowth(readDebt(owner), next));
    if (failures.length === 0) write(owner, next);
  }
  for (const failure of failures) console.error(failure);
  return failures.length === 0 ? 0 : 1;
}

function debtAt(ref: string, owner: string): P10Debt {
  const shown = spawnSync('git', ['show', `${ref}:${debtLocation(owner)}`], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return shown.status === 0 ? parseP10Debt(shown.stdout) : {};
}

function checkAgainst(ref: string): number {
  const owners = new Set(
    spawnSync('git', ['ls-files', '*p10-debt.json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
      .stdout.split('\n')
      .filter((path) => path.length > 0)
      .map((path) => path.slice(0, path.length - P10_DEBT_FILE.length - 1))
  );
  const failures = [...owners].flatMap((owner) =>
    debtGrowth(debtAt(ref, owner), readDebt(owner))
  );
  for (const failure of failures) console.error(failure);
  return failures.length === 0 ? 0 : 1;
}

const against = process.argv.indexOf('--against');
const reference = against === -1 ? undefined : process.argv[against + 1];
process.exit(
  reference === undefined
    ? run(process.argv.includes('--adopt'))
    : checkAgainst(reference)
);
