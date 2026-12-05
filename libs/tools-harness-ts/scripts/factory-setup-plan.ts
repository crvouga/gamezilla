export type SetupOptions = {
  readonly checkOnly: boolean;
  readonly repoOverride?: string;
};

export type RepoReadiness = {
  readonly repo: string;
  readonly ownerType: string;
  readonly actionsCanApprovePrs: boolean;
  readonly allowAutoMerge: boolean;
  readonly hasAgentGeneratedLabel: boolean;
  readonly configuredSecrets: ReadonlySet<string>;
  readonly billingMode: 'seat' | 'org';
};

export type ReadinessItem = {
  readonly id: string;
  readonly ok: boolean;
  readonly label: string;
  readonly detail: string;
};

export type ProviderStatus = {
  readonly priority: number;
  readonly provider: string;
  readonly state: 'ok' | 'warn' | 'missing' | 'unsupported';
  readonly detail: string;
};

export type PatKind = 'copilot' | 'ci-trigger';

export type PatGuide = {
  readonly secretName: string;
  readonly tokenName: string;
  readonly description: string;
  readonly resourceOwner: string;
  readonly expiration: string;
  readonly repositoryAccess: string;
  readonly permissions: readonly string[];
  readonly url: string;
};

export const FACTORY_SETUP_CONFIG = {
  requiredSeatSecret: 'COPILOT_GITHUB_TOKEN',
  recommendedCiSecret: 'GH_AW_CI_TRIGGER_TOKEN',
  agentLabelName: 'agent-generated',
  patCreateUrl: 'https://github.com/settings/personal-access-tokens/new',
} as const;

export function parseSetupArgs(argv: readonly string[]): SetupOptions {
  let checkOnly = false;
  let repoOverride: string | undefined;
  let expectRepoValue = false;
  for (const arg of argv) {
    if (expectRepoValue) {
      const value = arg.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(value)) {
        throw new Error('Expected --repo <owner/repo>');
      }
      repoOverride = value;
      expectRepoValue = false;
    } else if (arg === '--check') {
      checkOnly = true;
    } else if (arg === '--repo') {
      expectRepoValue = true;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (expectRepoValue) throw new Error('Expected --repo <owner/repo>');
  return repoOverride === undefined
    ? { checkOnly }
    : { checkOnly, repoOverride };
}

export function detectBillingMode(markdown: string): 'seat' | 'org' {
  return /^\s*copilot-requests:\s*write\b/m.test(markdown) ? 'org' : 'seat';
}

export function setWorkflowBillingMode(
  markdown: string,
  mode: 'seat' | 'org'
): string {
  const target = mode === 'org' ? 'write' : 'none';
  return markdown.replace(
    /^(\s*copilot-requests:\s*)(?:none|write)\b/m,
    `$1${target}`
  );
}

export function evaluateReadiness(
  state: RepoReadiness
): readonly ReadinessItem[] {
  const hasCopilotSecret = state.configuredSecrets.has(
    FACTORY_SETUP_CONFIG.requiredSeatSecret
  );
  const hasCiSecret = state.configuredSecrets.has(
    FACTORY_SETUP_CONFIG.recommendedCiSecret
  );
  const copilotReady = state.billingMode === 'org' || hasCopilotSecret;
  return [
    {
      id: 'actions-pr',
      ok: state.actionsCanApprovePrs,
      label: 'Actions PR creation & approval',
      detail: state.actionsCanApprovePrs
        ? 'enabled'
        : 'disabled (enable Actions can_approve_pull_request_reviews)',
    },
    {
      id: 'auto-merge',
      ok: state.allowAutoMerge,
      label: 'Repository auto-merge',
      detail: state.allowAutoMerge ? 'enabled' : 'disabled',
    },
    {
      id: 'label',
      ok: state.hasAgentGeneratedLabel,
      label: `Label "${FACTORY_SETUP_CONFIG.agentLabelName}"`,
      detail: state.hasAgentGeneratedLabel ? 'present' : 'missing',
    },
    {
      id: 'copilot-auth',
      ok: copilotReady,
      label: 'Copilot subscription inference',
      detail:
        state.billingMode === 'org'
          ? 'organization billing (copilot-requests: write)'
          : hasCopilotSecret
            ? `${FACTORY_SETUP_CONFIG.requiredSeatSecret} configured`
            : `${FACTORY_SETUP_CONFIG.requiredSeatSecret} missing (fine-grained PAT with Copilot Requests)`,
    },
    {
      id: 'ci-trigger',
      ok: hasCiSecret,
      label: 'PR CI trigger token (recommended for auto-merge)',
      detail: hasCiSecret
        ? `${FACTORY_SETUP_CONFIG.recommendedCiSecret} configured`
        : `${FACTORY_SETUP_CONFIG.recommendedCiSecret} not set (GITHUB_TOKEN PRs will not trigger Verify PR automatically)`,
    },
  ];
}

export function evaluateProviderStatuses(
  state: RepoReadiness
): readonly ProviderStatus[] {
  const hasCopilotSecret = state.configuredSecrets.has(
    FACTORY_SETUP_CONFIG.requiredSeatSecret
  );
  const isOrg = state.billingMode === 'org';
  const codexState = isOrg || hasCopilotSecret ? 'ok' : 'missing';
  const codexDetail = isOrg
    ? 'gh-aw codex via org Copilot billing (copilot-requests: write)'
    : hasCopilotSecret
      ? `gh-aw codex via Copilot seat (${FACTORY_SETUP_CONFIG.requiredSeatSecret}); direct ChatGPT login unsupported by gh-aw`
      : `missing ${FACTORY_SETUP_CONFIG.requiredSeatSecret} (Copilot Requests PAT); direct ChatGPT login unsupported by gh-aw`;
  const claudeState = isOrg ? 'ok' : hasCopilotSecret ? 'warn' : 'missing';
  const claudeDetail = isOrg
    ? 'gh-aw claude via org Copilot billing (copilot-requests: write)'
    : hasCopilotSecret
      ? `gh-aw claude via ${FACTORY_SETUP_CONFIG.requiredSeatSecret} (personal PATs may get HTTP 401 on Copilot /models; org billing recommended); direct Claude Pro/Max OAuth unsupported by gh-aw`
      : `missing ${FACTORY_SETUP_CONFIG.requiredSeatSecret} (or org Copilot billing); direct Claude Pro/Max OAuth unsupported by gh-aw`;
  return [
    { priority: 1, provider: 'Codex', state: codexState, detail: codexDetail },
    {
      priority: 2,
      provider: 'Claude Code',
      state: claudeState,
      detail: claudeDetail,
    },
    {
      priority: 3,
      provider: 'Google Antigravity',
      state: 'unsupported',
      detail:
        'skipped under subscription-only policy (gh-aw agy engine requires metered GEMINI_API_KEY)',
    },
    {
      priority: 4,
      provider: 'Grok',
      state: 'unsupported',
      detail: 'skipped (no gh-aw engine or SuperGrok/X Premium auth)',
    },
  ];
}

export function formatProviderStatusReport(
  statuses: readonly ProviderStatus[]
): string {
  const lines = ['Provider status (subscription-only gh-aw priority order):'];
  for (const item of statuses) {
    lines.push(
      `  ${String(item.priority)}. [${item.state}] ${item.provider}: ${item.detail}`
    );
  }
  return `${lines.join('\n')}\n`;
}

export function formatReadinessReport(
  repo: string,
  items: readonly ReadinessItem[]
): string {
  const lines = [`Factory readiness for ${repo}:`];
  for (const item of items) {
    const mark = item.ok ? '[ok]' : '[missing]';
    lines.push(`  ${mark} ${item.label}: ${item.detail}`);
  }
  return `${lines.join('\n')}\n`;
}

function buildPrefilledPatUrl(params: Readonly<Record<string, string>>): string {
  const search = new URLSearchParams(params);
  return `${FACTORY_SETUP_CONFIG.patCreateUrl}?${search.toString()}`;
}

export function buildPatGuide(repo: string, kind: PatKind): PatGuide {
  const [owner = repo, repoName = repo] = repo.split('/');
  if (kind === 'copilot') {
    const tokenName = `${repoName}-factory-copilot`.slice(0, 40);
    const description = `Copilot inference for ${repo} Issue Factory (gh-aw)`;
    return {
      secretName: FACTORY_SETUP_CONFIG.requiredSeatSecret,
      tokenName,
      description,
      resourceOwner: owner,
      expiration: '90 days',
      repositoryAccess: 'Public repositories (default)',
      permissions: ['Account -> Copilot Requests: Read-only'],
      url: buildPrefilledPatUrl({
        name: tokenName,
        description,
        target_name: owner,
        expires_in: '90',
        copilot_requests: 'read',
      }),
    };
  }
  const tokenName = `${repoName}-factory-ci-trigger`.slice(0, 40);
  const description = `Trigger Verify PR and auto-merge for ${repo} Issue Factory PRs`;
  return {
    secretName: FACTORY_SETUP_CONFIG.recommendedCiSecret,
    tokenName,
    description,
    resourceOwner: owner,
    expiration: '90 days',
    repositoryAccess: `Only select repositories -> ${repo}`,
    permissions: [
      'Repository -> Contents: Read and write',
      'Repository -> Pull requests: Read and write',
    ],
    url: buildPrefilledPatUrl({
      name: tokenName,
      description,
      target_name: owner,
      expires_in: '90',
      contents: 'write',
      pull_requests: 'write',
    }),
  };
}

export function formatPatGuide(guide: PatGuide): string {
  const lines = [
    `--- ${guide.secretName} (fine-grained PAT form values) ---`,
    `  Pre-filled URL:    ${guide.url}`,
    `  Token name:        ${guide.tokenName}`,
    `  Description:       ${guide.description}`,
    `  Resource owner:    ${guide.resourceOwner}`,
    `  Expiration:        ${guide.expiration}`,
    `  Repository access: ${guide.repositoryAccess}`,
    '  Permissions:',
    ...guide.permissions.map((perm) => `    - ${perm}`),
    '----------------------------------------------------------',
  ];
  return lines.join('\n');
}
