import type { PatchFileDiff, SecurityGateFinding } from './types';

const PROTECTED_PREFIXES: readonly string[] = [
  '.github/',
  'libs/factory-security-gate-harness-ts/',
  'libs/srp-lint-harness-ts/',
  'libs/infra-shared-ts/',
  'libs/infra-server-ts/',
  'libs/tools-harness-ts/scripts/ci-budget',
  'libs/tools-harness-ts/scripts/ci-watchdog',
  'libs/tools-harness-ts/scripts/workflow-',
  'libs/tools-harness-ts/scripts/p10-',
  'libs/tools-harness-ts/scripts/determinism-',
  'libs/tools-harness-ts/scripts/package-boundaries',
  'libs/tools-harness-ts/scripts/lint-package',
  'libs/tools-harness-ts/scripts/verify-',
  'libs/tools-harness-ts/scripts/agent-text',
  'libs/tools-harness-ts/scripts/sync-agent-',
  'mise-tasks/',
];

const PROTECTED_EXACT: ReadonlySet<string> = new Set([
  'libs/tools-harness-ts/ci-budgets.json',
  'libs/tools-harness-ts/technology-footprint.json',
  'mise.toml',
  'biome.json',
  'biome.shared.json',
  'oxlint.config.mts',
  'tsconfig.base.json',
  'tsconfig.json',
  'tsconfig.paths.json',
  'turbo.json',
  'package.json',
  'bun.lock',
  '.gitleaks.toml',
  '.gitguardian.yaml',
  '.infisical.json',
  '.infisical.yaml',
  '.mcp.json',
  'skills-lock.json',
  'SECURITY.md',
  'LICENSE',
]);

const SECURITY_SENSITIVE_PREFIXES: readonly string[] = [
  'libs/auth-',
  'libs/permissions-',
  'libs/secrets-',
  'libs/billing-',
  'libs/account-privacy-',
  'pkgs/auth-',
  'pkgs/secret-store-',
  'pkgs/secure-storage-',
  'pkgs/db-migrate-',
  'pkgs/billing-',
];

const DEPENDENCY_MANIFEST_KEYS_RE =
  /"(?:dependencies|devDependencies|optionalDependencies|peerDependencies|overrides|trustedDependencies|scripts|bin)"\s*:/;

const NESTED_SRC_RE = /^(?:apps|libs|pkgs)\/[^/]+\/src\/[^/]+\/.+/;
const CLIENT_COMPONENT_SLICE_RE = /^pkgs\/[^/]+-client-ts\/src\/[^/]+\/[^/]+$/;

export function isProtectedPath(path: string): boolean {
  if (PROTECTED_EXACT.has(path)) return true;
  return PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix));
}

export function isSecuritySensitivePath(path: string): boolean {
  return SECURITY_SENSITIVE_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function checkProtectedAndSensitive(
  file: PatchFileDiff
): SecurityGateFinding[] {
  const findings: SecurityGateFinding[] = [];
  const paths =
    file.oldPath !== undefined ? [file.path, file.oldPath] : [file.path];
  for (const target of paths) {
    if (isProtectedPath(target)) {
      findings.push({
        category: 'protected_path',
        severity: 'block_publish',
        path: target,
        message:
          'modifies protected security, CI, toolchain, or factory control-plane file',
      });
    } else if (isSecuritySensitivePath(target)) {
      findings.push({
        category: 'security_boundary',
        severity: 'block_automerge',
        path: target,
        message:
          'modifies security-sensitive boundary (auth, permissions, secrets, billing, or migrations); requires human review',
      });
    }
  }
  return findings;
}

function checkDependencyRestrictions(
  file: PatchFileDiff
): SecurityGateFinding[] {
  if (file.path !== 'package.json' && !file.path.endsWith('/package.json')) {
    return [];
  }
  const changed = [...file.addedLines, ...file.removedLines];
  if (!changed.some((line) => DEPENDENCY_MANIFEST_KEYS_RE.test(line))) {
    return [];
  }
  return [
    {
      category: 'dependency_restriction',
      severity: 'block_publish',
      path: file.path,
      message:
        'autonomous PRs may not modify package dependencies, overrides, or lifecycle scripts',
    },
  ];
}

function checkFlatSrcBoundary(file: PatchFileDiff): SecurityGateFinding[] {
  if (file.isDeleted) return [];
  if (!NESTED_SRC_RE.test(file.path)) return [];
  if (CLIENT_COMPONENT_SLICE_RE.test(file.path)) return [];
  return [
    {
      category: 'architectural_boundary',
      severity: 'block_publish',
      path: file.path,
      message:
        'nested directory inside src/ violates flat-src architectural boundary',
    },
  ];
}

export function evaluatePathPolicies(
  files: readonly PatchFileDiff[]
): readonly SecurityGateFinding[] {
  return files.flatMap((file) => [
    ...checkProtectedAndSensitive(file),
    ...checkDependencyRestrictions(file),
    ...checkFlatSrcBoundary(file),
  ]);
}
