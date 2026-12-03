import { analyzeP10 } from './p10-analyze';
import {
  P10_BURN_DOWN_RULES,
  P10_EXCEPTIONS,
  type P10Exception,
} from './p10-policy';
import {
  P10_RULE_IDS,
  type P10Finding,
  type P10RuleId,
  p10Rule,
} from './p10-rules';

export type P10Debt = Readonly<
  Record<string, Readonly<Record<string, number>>>
>;

export type P10Source = { readonly path: string; readonly text: string };

export const P10_SOURCE_FILE = /\.[cm]?[jt]sx?$/;

export function isP10Source(
  path: string,
  excludedPrefixes: readonly string[] = []
): boolean {
  return (
    P10_SOURCE_FILE.test(path) &&
    !excludedPrefixes.some((prefix) => path.startsWith(prefix))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseFileCounts(rule: string, files: unknown): Record<string, number> {
  if (!isRecord(files))
    throw new Error(`p10-debt.json: ${rule} must map files to counts`);
  const counts: Record<string, number> = {};
  for (const [file, count] of Object.entries(files)) {
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1)
      throw new Error(`p10-debt.json: ${rule} ${file} needs a positive count`);
    counts[file] = count;
  }
  return counts;
}

export function parseP10Debt(text: string): P10Debt {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed))
    throw new Error('p10-debt.json must be an object keyed by rule id');
  const debt: Record<string, Record<string, number>> = {};
  for (const [rule, files] of Object.entries(parsed))
    debt[rule] = parseFileCounts(rule, files);
  return debt;
}

function debtShapeViolations(debt: P10Debt): string[] {
  const issues: string[] = [];
  for (const rule of Object.keys(debt)) {
    if (!P10_BURN_DOWN_RULES.some((id) => id === rule))
      issues.push(
        `p10-debt.json: ${rule} is not a burn-down rule; it is enforced at zero and cannot carry debt`
      );
  }
  return issues;
}

function exceptionKey(rule: string, path: string): string {
  return `${rule}\0${path}`;
}

type Tally = {
  readonly byFile: Map<string, Map<P10RuleId, P10Finding[]>>;
  readonly excepted: Map<string, number>;
};

function tally(
  sources: readonly P10Source[],
  exceptions: readonly P10Exception[]
): Tally {
  const granted = new Set(
    exceptions.map((entry) => exceptionKey(entry.rule, entry.path))
  );
  const byFile: Tally['byFile'] = new Map();
  const excepted: Tally['excepted'] = new Map();
  for (const source of sources) {
    const perRule = new Map<P10RuleId, P10Finding[]>();
    for (const finding of analyzeP10(source.path, source.text)) {
      const key = exceptionKey(finding.rule, source.path);
      if (granted.has(key)) {
        excepted.set(key, (excepted.get(key) ?? 0) + 1);
        continue;
      }
      perRule.set(finding.rule, [
        ...(perRule.get(finding.rule) ?? []),
        finding,
      ]);
    }
    byFile.set(source.path, perRule);
  }
  return { byFile, excepted };
}

function exceptionViolations(
  exceptions: readonly P10Exception[],
  excepted: ReadonlyMap<string, number>,
  paths: ReadonlySet<string>
): string[] {
  const issues: string[] = [];
  for (const entry of exceptions) {
    if (!paths.has(entry.path)) continue;
    const actual = excepted.get(exceptionKey(entry.rule, entry.path)) ?? 0;
    if (actual !== entry.count)
      issues.push(
        `${entry.path}: the audited ${entry.rule} exception covers ${entry.count} occurrences but the file has ${actual}. An exception is exact: remove the new occurrence, or lower the count when one is fixed.`
      );
  }
  return issues;
}

function describe(path: string, finding: P10Finding): string {
  const rule = p10Rule(finding.rule);
  return `${path}:${finding.line}: ${finding.rule} ${finding.message} (${rule.remedy})`;
}

function compareToDebt(
  path: string,
  rule: P10RuleId,
  findings: readonly P10Finding[],
  allowed: number
): string[] {
  if (findings.length === allowed) return [];
  if (findings.length < allowed)
    return [
      `${path}: ${rule} debt is stale — ${findings.length} remain of ${allowed} recorded. Lower the count in p10-debt.json to ${findings.length}${findings.length === 0 ? ' (delete the entry)' : ''}.`,
    ];
  return [
    `${path}: ${rule} has ${findings.length} violations; the recorded debt is ${allowed} and debt never grows. Fix the new ones:`,
    ...findings.map((finding) => `  ${describe(path, finding)}`),
  ];
}

function fileViolations(
  path: string,
  perRule: ReadonlyMap<P10RuleId, readonly P10Finding[]>,
  debt: P10Debt
): string[] {
  const issues: string[] = [];
  for (const rule of P10_RULE_IDS) {
    const findings = perRule.get(rule) ?? [];
    const allowed = debt[rule]?.[path] ?? 0;
    if (allowed === 0) issues.push(...findings.map((f) => describe(path, f)));
    else issues.push(...compareToDebt(path, rule, findings, allowed));
  }
  return issues;
}

function orphanDebt(debt: P10Debt, paths: ReadonlySet<string>): string[] {
  const issues: string[] = [];
  for (const [rule, files] of Object.entries(debt)) {
    for (const path of Object.keys(files)) {
      if (!paths.has(path))
        issues.push(
          `p10-debt.json: ${rule} names ${path}, which is not a first-party source file here; delete the entry.`
        );
    }
  }
  return issues;
}

export function p10Violations(options: {
  readonly sources: readonly P10Source[];
  readonly debt: P10Debt;
  readonly exceptions?: readonly P10Exception[];
  readonly excludedPrefixes?: readonly string[];
}): string[] {
  const sources = options.sources.filter((source) =>
    isP10Source(source.path, options.excludedPrefixes)
  );
  const exceptions = options.exceptions ?? P10_EXCEPTIONS;
  const { byFile, excepted } = tally(sources, exceptions);
  const paths = new Set(sources.map((source) => source.path));
  const issues = debtShapeViolations(options.debt);
  for (const [path, perRule] of byFile)
    issues.push(...fileViolations(path, perRule, options.debt));
  issues.push(...orphanDebt(options.debt, paths));
  issues.push(...exceptionViolations(exceptions, excepted, paths));
  return issues;
}

export function measureP10(
  sources: readonly P10Source[],
  exceptions: readonly P10Exception[] = P10_EXCEPTIONS,
  excludedPrefixes: readonly string[] = []
): P10Debt {
  const measured: Record<string, Record<string, number>> = {};
  const { byFile } = tally(
    sources.filter((source) => isP10Source(source.path, excludedPrefixes)),
    exceptions
  );
  for (const [path, perRule] of byFile) {
    for (const [rule, findings] of perRule) {
      measured[rule] = { ...measured[rule], [path]: findings.length };
    }
  }
  return measured;
}

export function debtGrowth(base: P10Debt, head: P10Debt): string[] {
  const issues: string[] = [];
  for (const [rule, files] of Object.entries(head)) {
    for (const [path, count] of Object.entries(files)) {
      const previous = base[rule]?.[path] ?? 0;
      if (count > previous)
        issues.push(`${path}: ${rule} debt grows from ${previous} to ${count}`);
    }
  }
  return issues;
}
