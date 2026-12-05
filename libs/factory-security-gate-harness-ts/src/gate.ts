import { evaluateContentPolicies } from './content-policy';
import { parseUnifiedDiff } from './diff-parser';
import { evaluatePathPolicies } from './path-policy';
import {
  DEFAULT_GATE_LIMITS,
  type PatchFileDiff,
  type SecurityGateFinding,
  type SecurityGateLimits,
  type SecurityGateVerdict,
} from './types';

function checkScopeLimits(
  files: readonly PatchFileDiff[],
  linesAdded: number,
  linesDeleted: number,
  limits: SecurityGateLimits
): SecurityGateFinding[] {
  const findings: SecurityGateFinding[] = [];
  if (files.length === 0) {
    findings.push({
      category: 'hostile_patch',
      severity: 'block_publish',
      path: '(patch)',
      message: 'empty patch produced; nothing to publish',
    });
  }
  if (files.length > limits.maxFilesChanged) {
    findings.push({
      category: 'scope_exceeded',
      severity: 'block_publish',
      path: '(patch)',
      message: `changes ${String(files.length)} files (max ${String(limits.maxFilesChanged)})`,
    });
  }
  if (linesAdded > limits.maxLinesAdded) {
    findings.push({
      category: 'scope_exceeded',
      severity: 'block_publish',
      path: '(patch)',
      message: `adds ${String(linesAdded)} lines (max ${String(limits.maxLinesAdded)})`,
    });
  }
  if (linesDeleted > limits.maxLinesDeleted) {
    findings.push({
      category: 'scope_exceeded',
      severity: 'block_publish',
      path: '(patch)',
      message: `deletes ${String(linesDeleted)} lines (max ${String(limits.maxLinesDeleted)})`,
    });
  }
  return findings;
}

export function evaluatePatchSecurity(
  patchText: string,
  limits: SecurityGateLimits = DEFAULT_GATE_LIMITS
): SecurityGateVerdict {
  const parsed = parseUnifiedDiff(patchText, limits.maxPatchBytes);
  const linesAdded = parsed.files.reduce(
    (sum, file) => sum + file.addedLines.length,
    0
  );
  const linesDeleted = parsed.files.reduce(
    (sum, file) => sum + file.removedLines.length,
    0
  );
  const findings: SecurityGateFinding[] = [
    ...parsed.findings,
    ...(parsed.findings.length === 0
      ? checkScopeLimits(parsed.files, linesAdded, linesDeleted, limits)
      : []),
    ...evaluatePathPolicies(parsed.files),
    ...evaluateContentPolicies(parsed.files),
  ];
  const hasPublishBlocker = findings.some(
    (finding) => finding.severity === 'block_publish'
  );
  return {
    allowedToPublish: !hasPublishBlocker,
    allowedToAutoMerge: findings.length === 0,
    filesChanged: parsed.files.map((file) => file.path),
    linesAdded,
    linesDeleted,
    findings,
  };
}
