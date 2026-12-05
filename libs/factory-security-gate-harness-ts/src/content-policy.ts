import type { PatchFileDiff, SecurityGateFinding } from './types';

const SECRET_LINE_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]+ PRIVATE KEY-----/,
  /\bc_oauth_token_[A-Za-z0-9._-]{8,}\b/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/,
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}\b/,
  /\bxai-[A-Za-z0-9_-]{16,}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /Authorization['"]?\s*[:=]\s*['"]Bearer\s+[A-Za-z0-9._-]{20,}/i,
];

const DANGEROUS_CAPABILITY_PATTERNS: readonly {
  readonly pattern: RegExp;
  readonly label: string;
}[] = [
  {
    pattern: /\/\/\s*@io-wall-ok\b/,
    label: 'new @io-wall-ok capability grant',
  },
  { pattern: /\beval\s*\(/, label: 'dynamic eval()' },
  { pattern: /\bnew\s+Function\s*\(/, label: 'dynamic Function constructor' },
  {
    pattern: /['"](?:node:)?child_process['"]/,
    label: 'child_process spawning',
  },
  { pattern: /\bBun\.(?:spawn|spawnSync)\s*\(/, label: 'Bun.spawn subprocess' },
  {
    pattern: /['"]node:(?:http|https|net|dgram|tls|vm)['"]/,
    label: 'raw network/vm builtin',
  },
  {
    pattern: /\b(?:globalThis|window)\s*\[/,
    label: 'computed global object access',
  },
  {
    pattern: /\bprocess\.(?:env|binding|dlopen)\b/,
    label: 'ambient process.env/binding access',
  },
  {
    pattern: /\b(?:fetch|WebSocket)\s*\(/,
    label: 'direct ambient network call',
  },
  {
    pattern: /\b(?:writeFileSync|rmSync|unlinkSync)\s*\(/,
    label: 'direct filesystem mutation',
  },
];

const TEST_WEAKENING_PATTERNS: readonly {
  readonly pattern: RegExp;
  readonly label: string;
}[] = [
  {
    pattern: /\b(?:test|it|describe)\.(?:skip|only|todo)\s*\(/,
    label: 'skipped or focused test',
  },
  {
    pattern: /\b(?:xtest|xit|xdescribe|fit|fdescribe)\s*\(/,
    label: 'disabled or focused test',
  },
  { pattern: /\bbiome-ignore\b/, label: 'biome suppression comment' },
  { pattern: /\boxlint-disable\b/, label: 'oxlint suppression comment' },
  { pattern: /\beslint-disable\b/, label: 'eslint suppression comment' },
  {
    pattern: /@ts-(?:ignore|expect-error|nocheck)\b/,
    label: 'TypeScript suppression directive',
  },
  { pattern: /\bzizmor:\s*ignore\b/, label: 'zizmor suppression directive' },
];

const AUTH_GUARD_RE =
  /\b(?:requireAuth|assertAuthorized|checkPermission|hasPermission|verifyToken|assertTenant|tenantId|ownerId|organizationId|actorAssociation)\b/;

const CROSS_PKG_ESCAPE_RE =
  /(?:import|export)[\s\S]*?from\s+['"](?:\.\.\/\.\.\/|(?:apps|libs|pkgs)\/[^'"]+\/src\/)/;

function isTestPath(path: string): boolean {
  return /(?:^|\/)tests\/|\.test\.[cm]?[jt]sx?$|\.spec\.[cm]?[jt]sx?$/.test(
    path
  );
}

function isProductionCode(path: string): boolean {
  return /\.[cm]?[jt]sx?$/.test(path) && !isTestPath(path);
}

function checkSecrets(file: PatchFileDiff): SecurityGateFinding[] {
  for (const line of file.addedLines) {
    if (SECRET_LINE_PATTERNS.some((pattern) => pattern.test(line))) {
      return [
        {
          category: 'secret_detected',
          severity: 'block_publish',
          path: file.path,
          message: 'added code matches credential or secret pattern',
        },
      ];
    }
  }
  return [];
}

function checkCapabilities(file: PatchFileDiff): SecurityGateFinding[] {
  if (!isProductionCode(file.path)) return [];
  const findings: SecurityGateFinding[] = [];
  for (const { pattern, label } of DANGEROUS_CAPABILITY_PATTERNS) {
    if (file.addedLines.some((line) => pattern.test(line))) {
      findings.push({
        category: 'dangerous_capability',
        severity: 'block_publish',
        path: file.path,
        message: `prohibited capability introduced in production code: ${label}`,
      });
    }
  }
  return findings;
}

function checkTestAndLintIntegrity(file: PatchFileDiff): SecurityGateFinding[] {
  const findings: SecurityGateFinding[] = [];
  if (file.isDeleted && isTestPath(file.path)) {
    findings.push({
      category: 'test_integrity',
      severity: 'block_publish',
      path: file.path,
      message: 'deleting test files is prohibited in autonomous PRs',
    });
  }
  for (const { pattern, label } of TEST_WEAKENING_PATTERNS) {
    if (file.addedLines.some((line) => pattern.test(line))) {
      findings.push({
        category: 'test_integrity',
        severity: 'block_publish',
        path: file.path,
        message: `weakening tests or static analysis is prohibited: ${label}`,
      });
    }
  }
  return findings;
}

function checkAuthInvariants(file: PatchFileDiff): SecurityGateFinding[] {
  if (!isProductionCode(file.path)) return [];
  const removedGuards = file.removedLines.filter((line) =>
    AUTH_GUARD_RE.test(line)
  ).length;
  if (removedGuards === 0) return [];
  const addedGuards = file.addedLines.filter((line) =>
    AUTH_GUARD_RE.test(line)
  ).length;
  if (addedGuards >= removedGuards) return [];
  return [
    {
      category: 'authorization_invariant',
      severity: 'block_automerge',
      path: file.path,
      message: `removes authorization or tenant-isolation references (${String(removedGuards)} removed, ${String(addedGuards)} added); requires human review`,
    },
  ];
}

function checkImportBoundaries(file: PatchFileDiff): SecurityGateFinding[] {
  if (!isProductionCode(file.path)) return [];
  if (!file.addedLines.some((line) => CROSS_PKG_ESCAPE_RE.test(line))) {
    return [];
  }
  return [
    {
      category: 'architectural_boundary',
      severity: 'block_publish',
      path: file.path,
      message:
        'relative import escapes package boundary or reaches into private src/',
    },
  ];
}

export function evaluateContentPolicies(
  files: readonly PatchFileDiff[]
): readonly SecurityGateFinding[] {
  return files.flatMap((file) => [
    ...checkSecrets(file),
    ...checkCapabilities(file),
    ...checkTestAndLintIntegrity(file),
    ...checkAuthInvariants(file),
    ...checkImportBoundaries(file),
  ]);
}
