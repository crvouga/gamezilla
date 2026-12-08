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

const AGENT_LABELS: ReadonlySet<string> = new Set([
  'agentic-workflow',
  'agent-generated',
]);

export type AgentScopeInput = {
  readonly actor: string;
  readonly labels: readonly string[];
  readonly changedPaths: readonly string[];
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
  if (!isAgentPrActor(input.actor, input.labels)) return [];
  const bypass = input.labels.some(
    (label) => label.trim() === ALLOW_GOVERNANCE_LABEL
  );
  if (bypass) return [];
  const hits = input.changedPaths.filter(isRestrictedGovernancePath).sort();
  if (hits.length === 0) return [];
  return [
    `agent PR actor "${input.actor}" modified governance/CI/infra path(s) without label "${ALLOW_GOVERNANCE_LABEL}": ${hits.join(', ')}`,
  ];
}
