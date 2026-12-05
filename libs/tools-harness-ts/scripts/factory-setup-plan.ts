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
  readonly kind: PatKind;
  readonly secretName: string;
  readonly tokenName: string;
  readonly description: string;
  readonly resourceOwner: string;
  readonly expiration: string;
  readonly repositoryAccess: string;
  readonly permissions: readonly string[];
  readonly url: string;
  readonly manageUrl: string;
};

export type TokenValidationResult =
  | { readonly ok: true; readonly summary: string }
  | { readonly ok: false; readonly error: string };

export const FACTORY_SETUP_CONFIG = {
  requiredSeatSecret: 'COPILOT_GITHUB_TOKEN',
  recommendedCiSecret: 'GH_AW_CI_TRIGGER_TOKEN',
  agentLabelName: 'agent-generated',
  patCreateUrl: 'https://github.com/settings/personal-access-tokens/new',
  patListUrl: 'https://github.com/settings/personal-access-tokens',
  copilotModelsUrl: 'https://api.githubcopilot.com/models',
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
  const readyState = isOrg || hasCopilotSecret ? 'ok' : 'missing';
  const authLabel = isOrg
    ? 'org Copilot billing (copilot-requests: write)'
    : hasCopilotSecret
      ? `Copilot seat (${FACTORY_SETUP_CONFIG.requiredSeatSecret})`
      : `missing ${FACTORY_SETUP_CONFIG.requiredSeatSecret} (Copilot Requests PAT)`;
  return [
    {
      priority: 1,
      provider: 'Codex',
      state: readyState,
      detail: `gh-aw codex via ${authLabel}`,
    },
    {
      priority: 2,
      provider: 'Claude',
      state: readyState,
      detail: `gh-aw copilot (claude-sonnet-4.6) via ${authLabel}`,
    },
    {
      priority: 3,
      provider: 'Google Gemini',
      state: readyState,
      detail: `gh-aw copilot (gemini-4-argon) via ${authLabel}`,
    },
    {
      priority: 4,
      provider: 'Grok',
      state: readyState,
      detail: `gh-aw copilot (grok-4.7) via ${authLabel}`,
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

function formatTokenName(base: string, suffix?: string): string {
  if (suffix === undefined || suffix.length === 0) return base.slice(0, 40);
  const cleanSuffix = suffix.replace(/[^a-zA-Z0-9-]/g, '');
  if (cleanSuffix.length === 0) return base.slice(0, 40);
  const maxBase = Math.max(1, 40 - cleanSuffix.length - 1);
  return `${base.slice(0, maxBase)}-${cleanSuffix}`;
}

export function buildPatGuide(
  repo: string,
  kind: PatKind,
  tokenSuffix?: string
): PatGuide {
  const [owner = repo, repoName = repo] = repo.split('/');
  if (kind === 'copilot') {
    const tokenName = formatTokenName(`${repoName}-factory-copilot`, tokenSuffix);
    const description = `Copilot inference for ${repo} Issue Factory (gh-aw)`;
    return {
      kind,
      secretName: FACTORY_SETUP_CONFIG.requiredSeatSecret,
      tokenName,
      description,
      resourceOwner: owner,
      expiration: '90 days',
      repositoryAccess: 'Public repositories (default)',
      permissions: ['Account permissions -> Copilot Requests: Read-only'],
      url: buildPrefilledPatUrl({
        name: tokenName,
        description,
        target_name: owner,
        expires_in: '90',
        user_copilot_requests: 'read',
      }),
      manageUrl: FACTORY_SETUP_CONFIG.patListUrl,
    };
  }
  const tokenName = formatTokenName(`${repoName}-factory-ci-trigger`, tokenSuffix);
  const description = `Trigger Verify PR and auto-merge for ${repo} Issue Factory PRs`;
  return {
    kind,
    secretName: FACTORY_SETUP_CONFIG.recommendedCiSecret,
    tokenName,
    description,
    resourceOwner: owner,
    expiration: '90 days',
    repositoryAccess: `Only select repositories -> ${repo}`,
    permissions: [
      'Repository permissions -> Contents: Read and write',
      'Repository permissions -> Pull requests: Read and write',
    ],
    url: buildPrefilledPatUrl({
      name: tokenName,
      description,
      target_name: owner,
      expires_in: '90',
      contents: 'write',
      pull_requests: 'write',
    }),
    manageUrl: FACTORY_SETUP_CONFIG.patListUrl,
  };
}

export function formatPatGuide(guide: PatGuide): string {
  const lines = [
    `--- ${guide.secretName} (fine-grained PAT form values) ---`,
    `  Pre-filled URL:    ${guide.url}`,
    `  Manage tokens:     ${guide.manageUrl}`,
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

export function formatRepoLinks(repo: string): string {
  const lines = [
    `Useful links for ${repo}:`,
    `  Actions settings:  https://github.com/${repo}/settings/actions`,
    `  Actions secrets:   https://github.com/${repo}/settings/secrets/actions`,
    `  Issue Factory:     https://github.com/${repo}/actions/workflows/issue-factory.yml`,
    `  Manage PATs:       ${FACTORY_SETUP_CONFIG.patListUrl}`,
  ];
  return `${lines.join('\n')}\n`;
}

export function validateTokenFormat(
  kind: PatKind,
  rawToken: string
): TokenValidationResult {
  const token = rawToken.trim();
  if (token.length === 0) {
    return { ok: false, error: 'Token is empty. Paste a fine-grained PAT.' };
  }
  if (token.startsWith('ghp_')) {
    return {
      ok: false,
      error:
        kind === 'copilot'
          ? 'Classic PATs (ghp_...) are not supported for Copilot. Create a fine-grained PAT (github_pat_...) with Account permissions -> Copilot Requests: Read-only.'
          : 'Classic PATs (ghp_...) are discouraged. Create a repository-scoped fine-grained PAT (github_pat_...).',
    };
  }
  if (token.startsWith('gho_')) {
    return {
      ok: false,
      error:
        'OAuth tokens (gho_...) are not supported here. Create a fine-grained PAT (github_pat_...).',
    };
  }
  if (!token.startsWith('github_pat_') || token.length < 30) {
    return {
      ok: false,
      error:
        'Unrecognized token format. Fine-grained GitHub PATs start with "github_pat_".',
    };
  }
  return { ok: true, summary: 'Token format looks valid (fine-grained PAT).' };
}

function countModelsFromPayload(bodyText: string): number | undefined {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (Array.isArray(parsed)) return parsed.length;
    if (typeof parsed !== 'object' || parsed === null) return undefined;
    if ('data' in parsed && Array.isArray(parsed.data)) {
      return parsed.data.length;
    }
    if ('models' in parsed && Array.isArray(parsed.models)) {
      return parsed.models.length;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function evaluateCopilotModelsResponse(
  status: number,
  bodyText: string
): TokenValidationResult {
  if (status === 200) {
    const modelCount = countModelsFromPayload(bodyText);
    const detail =
      modelCount !== undefined
        ? ` (${String(modelCount)} models advertised)`
        : '';
    return {
      ok: true,
      summary: `Verified Copilot Requests access on api.githubcopilot.com${detail}.`,
    };
  }
  const snippet = bodyText.trim().slice(0, 200);
  if (status === 401) {
    if (/copilot requests/i.test(snippet)) {
      return {
        ok: false,
        error:
          'Token rejected (HTTP 401): Personal Access Token does not have "Copilot Requests" permission. Enable Account permissions -> Copilot Requests: Read-only and generate a new token.',
      };
    }
    return {
      ok: false,
      error: `Token rejected (HTTP 401): invalid, revoked, or expired token.${snippet.length > 0 ? ` (${snippet})` : ''}`,
    };
  }
  if (status === 403) {
    return {
      ok: false,
      error:
        'Token forbidden (HTTP 403): account lacks an active Copilot subscription or Copilot Requests is blocked by policy.',
    };
  }
  return {
    ok: false,
    error: `Unexpected response from api.githubcopilot.com/models (HTTP ${String(status)}).${snippet.length > 0 ? ` (${snippet})` : ''}`,
  };
}

function hasPushPermission(repoPayload: unknown): boolean {
  if (typeof repoPayload !== 'object' || repoPayload === null) return false;
  if (!('permissions' in repoPayload)) return false;
  const perms = repoPayload.permissions;
  if (typeof perms !== 'object' || perms === null) return false;
  return 'push' in perms && perms.push === true;
}

export function evaluateCiTriggerResponses(options: {
  readonly repo: string;
  readonly repoStatus: number;
  readonly repoPayload: unknown;
  readonly pullsStatus: number;
}): TokenValidationResult {
  const { repo, repoStatus, repoPayload, pullsStatus } = options;
  if (repoStatus === 401 || pullsStatus === 401) {
    return {
      ok: false,
      error:
        'Token rejected (HTTP 401): invalid, revoked, or expired GitHub PAT.',
    };
  }
  if (repoStatus === 403 || repoStatus === 404) {
    return {
      ok: false,
      error: `Token cannot access ${repo} (HTTP ${String(repoStatus)}). Select "Only select repositories -> ${repo}" on the PAT form.`,
    };
  }
  if (repoStatus !== 200) {
    return {
      ok: false,
      error: `Unexpected GitHub API response for ${repo} (HTTP ${String(repoStatus)}).`,
    };
  }
  if (!hasPushPermission(repoPayload)) {
    return {
      ok: false,
      error: `Token lacks "Contents: Read and write" permission on ${repo} (push=false). Enable Repository permissions -> Contents: Read and write.`,
    };
  }
  if (pullsStatus === 403) {
    return {
      ok: false,
      error: `Token lacks "Pull requests" permission on ${repo} (HTTP 403). Enable Repository permissions -> Pull requests: Read and write.`,
    };
  }
  return {
    ok: true,
    summary: `Verified repository write access on ${repo} (Contents: write; Pull requests endpoint accessible).`,
  };
}
