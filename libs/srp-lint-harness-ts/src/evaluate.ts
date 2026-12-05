import { moduleCohesionFindings } from './module-cohesion';
import { packageCohesionFindings } from './package-cohesion';
import {
  SRP_RULE_IDS,
  type SrpFinding,
  type SrpPackageInput,
  type SrpRatchet,
  type SrpRuleId,
} from './rules';

export function measurePackageSrpFindings(
  input: SrpPackageInput
): readonly SrpFinding[] {
  return [
    ...packageCohesionFindings(input),
    ...moduleCohesionFindings(input.modules),
  ];
}

export function tallyFindingsByRule(
  findings: readonly SrpFinding[]
): Readonly<Partial<Record<SrpRuleId, number>>> {
  const counts: Partial<Record<SrpRuleId, number>> = {};
  for (const finding of findings) {
    counts[finding.rule] = (counts[finding.rule] ?? 0) + 1;
  }
  return counts;
}

function formatFinding(finding: SrpFinding): string {
  return `${finding.target}: ${finding.rule} ${finding.message} (${finding.remedy})`;
}

function ruleViolations(
  pkg: string,
  rule: SrpRuleId,
  actualList: readonly SrpFinding[],
  allowed: number
): string[] {
  if (actualList.length > allowed) {
    const out = actualList.map(formatFinding);
    if (allowed > 0) {
      out.push(
        `${pkg}: ${rule} grew from ratcheted ${String(allowed)} to ${String(actualList.length)} — never increase SRP debt`
      );
    }
    return out;
  }
  if (actualList.length < allowed) {
    return [
      `${pkg}: ${rule} improved from ratcheted ${String(allowed)} to ${String(actualList.length)} — lower its count in libs/srp-lint-harness-ts/srp-ratchet.json to lock in the win`,
    ];
  }
  return [];
}

export function evaluatePackageSrp(input: {
  readonly target: SrpPackageInput;
  readonly ratchet: SrpRatchet;
}): readonly string[] {
  const findings = measurePackageSrpFindings(input.target);
  const byRule = new Map<SrpRuleId, SrpFinding[]>();
  for (const finding of findings) {
    const list = byRule.get(finding.rule) ?? [];
    list.push(finding);
    byRule.set(finding.rule, list);
  }
  const allowedForPkg = input.ratchet[input.target.pkg] ?? {};
  return SRP_RULE_IDS.flatMap((rule) =>
    ruleViolations(
      input.target.pkg,
      rule,
      byRule.get(rule) ?? [],
      allowedForPkg[rule] ?? 0
    )
  );
}
