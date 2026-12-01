#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { measureP10, type P10Debt } from './p10-lint';
import { P10_BURN_DOWN_RULES } from './p10-policy';
import { P10_RULES, type P10RuleId } from './p10-rules';
import {
  P10_REPO_ROOT,
  readP10Sources,
  thirdPartyPrefixes,
} from './p10-sources';

export type CoverageMechanism =
  | { readonly analyzer: P10RuleId }
  | { readonly existing: string; readonly check: string };

export type CoverageGap = {
  readonly id: string;
  readonly description: string;
  readonly next: string;
};

export type CoverageEntry = {
  readonly title: string;
  readonly mechanisms: readonly CoverageMechanism[];
  readonly gaps: readonly CoverageGap[];
};

export type CoverageSource = {
  readonly schemaVersion: 1;
  readonly standard: string;
  readonly rules: Readonly<Record<string, CoverageEntry>>;
};

export type CoverageReport = {
  readonly schemaVersion: 1;
  readonly analyzerRules: readonly {
    readonly id: string;
    readonly rule: number;
    readonly status: 'enforced' | 'burn-down';
    readonly assurance: string;
    readonly limits: string;
    readonly violations: number | null;
  }[];
  readonly rules: CoverageSource['rules'];
};

export const COVERAGE_FILE = 'libs/tools-harness-ts/p10-coverage.json';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown, key: string): boolean {
  return isRecord(value) && typeof value[key] === 'string';
}

function isMechanism(value: unknown): value is CoverageMechanism {
  return (
    isText(value, 'analyzer') ||
    (isText(value, 'existing') && isText(value, 'check'))
  );
}

function isGap(value: unknown): value is CoverageGap {
  return (
    isText(value, 'id') && isText(value, 'description') && isText(value, 'next')
  );
}

function isEntry(value: unknown): value is CoverageEntry {
  return (
    isRecord(value) &&
    typeof value['title'] === 'string' &&
    Array.isArray(value['mechanisms']) &&
    value['mechanisms'].every(isMechanism) &&
    Array.isArray(value['gaps']) &&
    value['gaps'].every(isGap)
  );
}

export function parseCoverageSource(value: unknown): CoverageSource {
  const rules = isRecord(value) ? value['rules'] : undefined;
  if (!isRecord(value) || value['schemaVersion'] !== 1 || !isRecord(rules))
    throw new Error(`${COVERAGE_FILE} must declare schemaVersion 1 and rules`);
  const entries = Object.entries(rules);
  if (!entries.every(([, entry]) => isEntry(entry)))
    throw new Error(`${COVERAGE_FILE} has a malformed rule entry`);
  return {
    schemaVersion: 1,
    standard: String(value['standard']),
    rules: Object.fromEntries(
      entries.filter((entry): entry is [string, CoverageEntry] =>
        isEntry(entry[1])
      )
    ),
  };
}

export function readCoverageSource(): CoverageSource {
  const text = readFileSync(join(P10_REPO_ROOT, COVERAGE_FILE), 'utf8');
  return parseCoverageSource(JSON.parse(text));
}

function total(measured: P10Debt | undefined, rule: P10RuleId): number | null {
  if (measured === undefined) return null;
  return Object.values(measured[rule] ?? {}).reduce(
    (sum, count) => sum + count,
    0
  );
}

export function buildCoverage(
  source: CoverageSource,
  measured?: P10Debt
): CoverageReport {
  return {
    schemaVersion: 1,
    analyzerRules: P10_RULES.map((rule) => ({
      id: rule.id,
      rule: rule.rule,
      status: P10_BURN_DOWN_RULES.includes(rule.id) ? 'burn-down' : 'enforced',
      assurance: rule.assurance,
      limits: rule.limits,
      violations: total(measured, rule.id),
    })),
    rules: source.rules,
  };
}

function measureRepository(): P10Debt {
  return measureP10(
    readP10Sources(P10_REPO_ROOT),
    undefined,
    thirdPartyPrefixes(P10_REPO_ROOT)
  );
}

if (import.meta.main) {
  const measured = process.argv.includes('--measure')
    ? measureRepository()
    : undefined;
  console.log(
    JSON.stringify(buildCoverage(readCoverageSource(), measured), null, 2)
  );
}
