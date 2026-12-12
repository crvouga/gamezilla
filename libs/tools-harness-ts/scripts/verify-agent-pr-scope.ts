import {
  governanceInvariantViolations,
  isWatchedGovernanceFile,
} from './governance-violations';

export const AGENT_RESTRICTED_PATHS: readonly string[] = [
  '.github/workflows/',
  '.github/actions/',
  '.gitguardian.yaml',
  '.gitleaks.toml',
  'bun.lock',
  'biome.json',
  'biome.shared.json',
  'oxlint.config.mts',
  'mise-tasks/',
  'mise.toml',
  'tsconfig.base.json',
  'turbo.json',
  'libs/infra-',
  'libs/secrets-',
  'libs/srp-lint-harness-ts/',
  'libs/tools-harness-ts/',
  'pkgs/secret-',
  'pkgs/secrets-',
];

export const ALLOW_GOVERNANCE_LABEL = 'allow-governance-change';

const AGENT_ACTORS: ReadonlySet<string> = new Set([
  'github-actions[bot]',
  'copilot-swe-agent[bot]',
  'app/copilot-swe-agent',
  'copilot',
  'dependabot[bot]',
  'renovate[bot]',
]);

const AGENT_LABELS: ReadonlySet<string> = new Set(['agentic-workflow']);

export type AgentScopeInput = {
  readonly actor: string;
  readonly labels: readonly string[];
  readonly changedPaths: readonly string[];
  readonly files?: Readonly<Record<string, string | null>>;
};

export function isAgentPrActor(
  actor: string,
  labels: readonly string[]
): boolean {
  const normalizedActor = actor.trim().toLowerCase();
  if (AGENT_ACTORS.has(normalizedActor)) return true;
  return labels.some((label) => AGENT_LABELS.has(label.trim().toLowerCase()));
}

export function isRestrictedGovernancePath(path: string): boolean {
  if (path.endsWith('.tf')) return true;
  return AGENT_RESTRICTED_PATHS.some((entry) =>
    entry.endsWith('/') || entry.endsWith('-')
      ? path.startsWith(entry)
      : path === entry
  );
}

export function parseLabelList(raw: string | undefined): readonly string[] {
  if (raw === undefined || raw.trim() === '') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  }
}

export function agentScopeViolations(
  input: AgentScopeInput
): readonly string[] {
  const watched = input.changedPaths.filter(isWatchedGovernanceFile);
  if (watched.length === 0) return [];
  const files: Record<string, string | null> = {};
  for (const path of watched) {
    const text = input.files?.[path];
    files[path] = text === undefined ? null : text;
  }
  const labeled = input.labels.some(
    (label) => label.trim() === ALLOW_GOVERNANCE_LABEL
  );
  const actor = labeled
    ? `${input.actor} (${ALLOW_GOVERNANCE_LABEL} does not skip checks)`
    : input.actor;
  return governanceInvariantViolations(files).map(
    (violation) => `${actor}: ${violation}`
  );
}

export type PrSizeBudget = {
  readonly maxFiles: number;
  readonly maxChangedLines: number;
};

export type PrSizeInput = {
  readonly changedFiles: number;
  readonly additions: number;
  readonly deletions: number;
};

export const DEFAULT_PR_SIZE_BUDGET: PrSizeBudget = {
  maxFiles: 40,
  maxChangedLines: 1_500,
};

export function agentPrSizeAdvisory(
  input: PrSizeInput,
  budget: PrSizeBudget = DEFAULT_PR_SIZE_BUDGET
): readonly string[] {
  const warnings: string[] = [];
  if (input.changedFiles > budget.maxFiles) {
    warnings.push(
      `PR touches ${String(input.changedFiles)} files (advisory budget: ${String(budget.maxFiles)} files); consider splitting if changes are separable.`
    );
  }
  const changedLines = input.additions + input.deletions;
  if (changedLines > budget.maxChangedLines) {
    warnings.push(
      `PR modifies ${String(changedLines)} lines (advisory budget: ${String(budget.maxChangedLines)} lines); consider keeping autonomous diffs small and reviewable.`
    );
  }
  return warnings;
}
