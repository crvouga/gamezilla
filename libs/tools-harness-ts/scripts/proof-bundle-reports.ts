import {
  isJsonRecord,
  jsonArrayField,
  jsonField,
  jsonRecordField,
  jsonString,
  jsonStringArray,
} from './json-fields';

function text(report: unknown, key: string): string | null {
  return jsonString(jsonField(report, key)) ?? null;
}

function items(report: unknown, key: string): readonly unknown[] {
  return jsonArrayField(report, key) ?? [];
}

function messages(report: unknown, key: string): readonly string[] {
  return jsonStringArray(jsonField(report, key)) ?? [];
}

function failedChecks(checks: readonly unknown[]) {
  return checks
    .filter((check) => jsonField(check, 'status') === 'fail')
    .map((check) => ({
      label: text(check, 'label') ?? text(check, 'id') ?? 'Unnamed check',
      problems: messages(check, 'problems'),
    }));
}

export function conformanceSummary(report: unknown) {
  const product = text(report, 'productConformance');
  const readiness = text(report, 'productionReadiness');
  if (product === null || readiness === null) return null;
  const lines = items(report, 'lines');
  return {
    product,
    readiness,
    revision: text(report, 'specRevision'),
    checks: lines.length,
    failures: failedChecks(lines),
    failedRequirements: failedChecks(items(report, 'requirements')),
  };
}

function assuranceClaim(claim: unknown) {
  return {
    id: text(claim, 'id') ?? 'Unnamed claim',
    classification: text(claim, 'claim') ?? 'Unclassified',
    statement: text(claim, 'statement'),
    limitations: messages(claim, 'limitations'),
    evidence: items(claim, 'evidence').map((entry) => ({
      kind: text(entry, 'kind') ?? 'Unclassified',
      name: text(entry, 'name') ?? text(entry, 'check') ?? text(entry, 'id'),
      classification: text(entry, 'classification'),
      bounds: text(entry, 'bounds'),
    })),
  };
}

export function assuranceSummary(report: unknown) {
  const invariants = jsonArrayField(report, 'invariants');
  if (invariants === undefined) return null;
  return {
    claims: invariants.map(assuranceClaim),
    assumptions: items(report, 'assumptions').map((assumption) => ({
      id: text(assumption, 'id') ?? 'Unnamed assumption',
      statement: text(assumption, 'statement'),
    })),
  };
}

export function guardrailSummary(report: unknown) {
  const rules = jsonRecordField(report, 'rules');
  if (rules === undefined) return null;
  const entries = Object.values(rules);
  const mechanisms = entries.flatMap((rule) => items(rule, 'mechanisms'));
  return {
    rules: entries.length,
    mechanisms: mechanisms.length,
    analyzers: mechanisms.filter((mechanism) =>
      jsonString(jsonField(mechanism, 'analyzer'))
    ).length,
    gaps: entries
      .flatMap((rule) => items(rule, 'gaps'))
      .map((gap) => ({
        id: text(gap, 'id') ?? 'Unnamed gap',
        description: text(gap, 'description'),
        next: text(gap, 'next'),
      })),
  };
}

function axeFinding(finding: unknown) {
  const nodes = jsonField(finding, 'nodes');
  return {
    id: text(finding, 'id') ?? 'Unnamed finding',
    impact: text(finding, 'impact'),
    nodes: typeof nodes === 'number' ? nodes : null,
  };
}

export function axeSummary(report: unknown) {
  if (!isJsonRecord(report)) return null;
  return Object.keys(report).flatMap((shot) => {
    const findings = jsonArrayField(report, shot);
    return findings === undefined
      ? []
      : [{ shot, findings: findings.map(axeFinding) }];
  });
}

export function unusedSummary(report: unknown) {
  const issues = jsonArrayField(report, 'issues');
  if (issues === undefined) return null;
  const count = (kind: string) =>
    issues.reduce<number>(
      (total, issue) => total + items(issue, kind).length,
      0
    );
  return {
    affectedFiles: issues.length,
    unusedFiles: count('files'),
    unusedExports: count('exports'),
    unusedTypes: count('types'),
    dependencyCycles: count('cycles'),
  };
}
