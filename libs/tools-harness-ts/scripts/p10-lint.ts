import { analyzeP10 } from './p10-analyze';
import { P10_EXCEPTIONS, type P10Exception } from './p10-policy';
import {
  P10_RULE_IDS,
  type P10Finding,
  type P10RuleId,
  p10Rule,
} from './p10-rules';

export type P10Counts = Readonly<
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

function fileViolations(
  path: string,
  perRule: ReadonlyMap<P10RuleId, readonly P10Finding[]>
): string[] {
  return P10_RULE_IDS.flatMap((rule) =>
    (perRule.get(rule) ?? []).map((finding) => describe(path, finding))
  );
}

export function p10Violations(options: {
  readonly sources: readonly P10Source[];
  readonly exceptions?: readonly P10Exception[];
  readonly excludedPrefixes?: readonly string[];
}): string[] {
  const sources = options.sources.filter((source) =>
    isP10Source(source.path, options.excludedPrefixes)
  );
  const exceptions = options.exceptions ?? P10_EXCEPTIONS;
  const { byFile, excepted } = tally(sources, exceptions);
  const paths = new Set(sources.map((source) => source.path));
  const issues: string[] = [];
  for (const [path, perRule] of byFile)
    issues.push(...fileViolations(path, perRule));
  issues.push(...exceptionViolations(exceptions, excepted, paths));
  return issues;
}

export function measureP10(
  sources: readonly P10Source[],
  exceptions: readonly P10Exception[] = P10_EXCEPTIONS,
  excludedPrefixes: readonly string[] = []
): P10Counts {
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
