#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  measurePackageSrpFindings,
  tallyFindingsByRule,
} from '../src/evaluate';
import type { SrpManifest, SrpRatchet, SrpSourceFile } from '../src/rules';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const RATCHET_PATH = join(
  REPO_ROOT,
  'libs/srp-lint-harness-ts/srp-ratchet.json'
);
const IGNORED_DIRS = new Set(['node_modules', '.cache', '.turbo', '.build']);
const MAX_SCAN_ENTRIES = 100_000;

function listSourceFiles(pkgDir: string): SrpSourceFile[] {
  const out: SrpSourceFile[] = [];
  const stack: string[] = [''];
  for (
    let steps = 0;
    steps < MAX_SCAN_ENTRIES && stack.length > 0;
    steps += 1
  ) {
    const rel = stack.pop();
    if (rel === undefined) break;
    const full = rel === '' ? pkgDir : join(pkgDir, rel);
    for (const entry of readdirSync(full, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const child = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        stack.push(child);
      } else if (/\.[cm]?[jt]sx?$/.test(entry.name)) {
        out.push({
          path: child,
          text: readFileSync(join(pkgDir, child), 'utf8'),
        });
      }
    }
  }
  return out;
}

function readManifest(path: string): SrpManifest {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {};
  }
  return parsed;
}

function measurePackageEntry(
  pkg: string,
  pkgDir: string
): Record<string, number> | undefined {
  const manifestPath = join(pkgDir, 'package.json');
  if (!existsSync(manifestPath)) return undefined;
  const findings = measurePackageSrpFindings({
    pkg,
    manifest: readManifest(manifestPath),
    modules: listSourceFiles(pkgDir),
  });
  if (findings.length === 0) return undefined;
  const tally = tallyFindingsByRule(findings);
  const sorted: Record<string, number> = {};
  for (const [rule, count] of Object.entries(tally).sort()) {
    if (count !== undefined && count > 0) sorted[rule] = count;
  }
  return Object.keys(sorted).length > 0 ? sorted : undefined;
}

function measureWorkspaceRatchet(): SrpRatchet {
  const ratchet: Record<string, Record<string, number>> = {};
  for (const tier of ['apps', 'libs', 'pkgs']) {
    const tierDir = join(REPO_ROOT, tier);
    if (!existsSync(tierDir)) continue;
    for (const name of readdirSync(tierDir).sort()) {
      const pkg = `${tier}/${name}`;
      const entry = measurePackageEntry(pkg, join(tierDir, name));
      if (entry !== undefined) ratchet[pkg] = entry;
    }
  }
  return ratchet;
}

if (import.meta.main) {
  const ratchet = measureWorkspaceRatchet();
  const text = `${JSON.stringify(ratchet, null, 2)}\n`;
  if (process.argv.includes('--write')) {
    writeFileSync(RATCHET_PATH, text, 'utf8');
    process.stdout.write(
      `wrote ${String(Object.keys(ratchet).length)} ratcheted packages to srp-ratchet.json\n`
    );
  } else {
    process.stdout.write(text);
  }
}
