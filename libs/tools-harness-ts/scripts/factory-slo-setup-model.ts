export const SLO_SETUP_SPEC = {
  productionEnv: 'production',
  dispatchSecretName: 'GH_DISPATCH_TOKEN',
  requiredLabels: ['incident', 'slo-failure', 'agent-ready'] as const,
  alertWorkflowPath: '.github/workflows/slo-alert-issues.yml',
  infraWorkflowFile: 'infra.yml',
  alertWorkflowFile: 'slo-alert-issues.yml',
  probeEventType: 'slo-setup-probe',
  minTokenLength: 20,
} as const;

export type SloSetupLinks = {
  readonly newFineGrainedPat: string;
  readonly productionEnv: string;
  readonly actionsSecrets: string;
  readonly labels: string;
  readonly infraWorkflow: string;
  readonly sloAlertWorkflow: string;
  readonly sloIssues: string;
  readonly pullRequests: string;
  readonly grafanaContactPoints: string | null;
  readonly grafanaPolicies: string | null;
};

export type WorkflowRunSummary = {
  readonly status: string;
  readonly conclusion: string | null;
  readonly url: string;
};

export type SloSetupSnapshot = {
  readonly repo: string;
  readonly grafanaStackSlug: string | null;
  readonly productionEnvExists: boolean;
  readonly dispatchSecretSet: boolean;
  readonly workflowOnMain: boolean;
  readonly missingLabels: readonly string[];
  readonly lastInfraRun: WorkflowRunSummary | null;
  readonly factoryCanPush: boolean;
};

export type ReadinessCheck = {
  readonly id: string;
  readonly label: string;
  readonly ok: boolean;
  readonly detail: string;
  readonly link?: string;
};

export type SloReadiness = {
  readonly ready: boolean;
  readonly checks: readonly ReadinessCheck[];
  readonly nextActions: readonly string[];
};

export type ProbeResult = {
  readonly ok: boolean;
  readonly message: string;
};

export function buildPrefilledPatUrl(repo: string): string {
  const [owner = repo] = repo.split('/');
  const params = new URLSearchParams({
    name: 'grafana-slo-alert-dispatch',
    description: `Grafana SLO alert repository_dispatch for ${repo}`,
    target_name: owner,
    expires_in: '90',
    contents: 'write',
  });
  return `https://github.com/settings/personal-access-tokens/new?${params.toString()}`;
}

export function buildSloSetupLinks(
  repo: string,
  grafanaStackSlug: string | null
): SloSetupLinks {
  const base = `https://github.com/${repo}`;
  const grafanaBase =
    grafanaStackSlug !== null && grafanaStackSlug.length > 0
      ? `https://${grafanaStackSlug}.grafana.net`
      : null;
  return {
    newFineGrainedPat: buildPrefilledPatUrl(repo),
    productionEnv: `${base}/settings/environments`,
    actionsSecrets: `${base}/settings/secrets/actions`,
    labels: `${base}/labels`,
    infraWorkflow: `${base}/actions/workflows/${SLO_SETUP_SPEC.infraWorkflowFile}`,
    sloAlertWorkflow: `${base}/actions/workflows/${SLO_SETUP_SPEC.alertWorkflowFile}`,
    sloIssues: `${base}/issues?q=is%3Aissue+is%3Aopen+label%3Aslo-failure`,
    pullRequests: `${base}/pulls`,
    grafanaContactPoints:
      grafanaBase !== null ? `${grafanaBase}/alerting/notifications` : null,
    grafanaPolicies:
      grafanaBase !== null ? `${grafanaBase}/alerting/routes` : null,
  };
}

export function validateDispatchTokenFormat(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return 'Token cannot be empty.';
  if (/\s/.test(trimmed)) return 'Token must not contain whitespace.';
  if (trimmed.length < SLO_SETUP_SPEC.minTokenLength) {
    return `Token must be at least ${String(SLO_SETUP_SPEC.minTokenLength)} characters.`;
  }
  return null;
}

export function isFineGrainedPat(value: string): boolean {
  return value.trim().startsWith('github_pat_');
}

export function classifyDispatchProbeStatus(
  status: number,
  repo: string
): ProbeResult {
  if (status === 204) {
    return {
      ok: true,
      message: `Verified: GitHub accepted repository_dispatch for ${repo} (Contents: Read and write confirmed).`,
    };
  }
  if (status === 401) {
    return {
      ok: false,
      message:
        'GitHub rejected the token (401 Unauthorized): check that you copied the full token and it has not expired.',
    };
  }
  if (status === 403) {
    return {
      ok: false,
      message: `GitHub denied dispatch on ${repo} (403 Forbidden): grant Repository permissions -> Contents: Read and write.`,
    };
  }
  if (status === 404) {
    return {
      ok: false,
      message: `GitHub returned 404 for ${repo}: make sure Repository access includes ${repo} (Only select repositories).`,
    };
  }
  return {
    ok: false,
    message: `Unexpected GitHub API response (HTTP ${String(status)}) while verifying token.`,
  };
}

function buildChecks(
  snapshot: SloSetupSnapshot,
  links: SloSetupLinks
): readonly ReadinessCheck[] {
  const labelDetail =
    snapshot.missingLabels.length === 0
      ? 'all required labels present (incident, slo-failure, agent-ready)'
      : `missing: ${snapshot.missingLabels.join(', ')}`;
  return [
    {
      id: 'production-env',
      label: `GitHub "${SLO_SETUP_SPEC.productionEnv}" environment`,
      ok: snapshot.productionEnvExists,
      detail: snapshot.productionEnvExists ? 'present' : 'missing',
      link: links.productionEnv,
    },
    {
      id: 'dispatch-secret',
      label: `${SLO_SETUP_SPEC.dispatchSecretName} secret (${SLO_SETUP_SPEC.productionEnv})`,
      ok: snapshot.dispatchSecretSet,
      detail: snapshot.dispatchSecretSet ? 'configured' : 'not set',
      link: links.productionEnv,
    },
    {
      id: 'workflow-on-main',
      label: `${SLO_SETUP_SPEC.alertWorkflowPath} on main`,
      ok: snapshot.workflowOnMain,
      detail: snapshot.workflowOnMain
        ? 'merged to main'
        : 'not on main yet (merge this branch first)',
      link: snapshot.workflowOnMain
        ? links.sloAlertWorkflow
        : links.pullRequests,
    },
    {
      id: 'labels',
      label: 'Repository labels',
      ok: snapshot.missingLabels.length === 0,
      detail: labelDetail,
      link: links.labels,
    },
    {
      id: 'factory-push',
      label: 'Factory worker push access',
      ok: snapshot.factoryCanPush,
      detail: snapshot.factoryCanPush
        ? 'authenticated user can push'
        : 'authenticated gh user lacks push permission',
    },
  ];
}

function buildNextActions(
  snapshot: SloSetupSnapshot,
  links: SloSetupLinks
): readonly string[] {
  const actions: string[] = [];
  if (!snapshot.dispatchSecretSet) {
    actions.push(
      `Create a fine-grained PAT (${links.newFineGrainedPat}) with Contents: Read and write on ${snapshot.repo} and store it as ${SLO_SETUP_SPEC.dispatchSecretName}.`
    );
  }
  if (!snapshot.workflowOnMain) {
    actions.push(
      `Merge this branch to main (${links.pullRequests}) so ${SLO_SETUP_SPEC.alertWorkflowPath} is active and Infra applies the incident label + Grafana contact point.`
    );
  } else if (snapshot.missingLabels.length > 0) {
    actions.push(
      `Run the Infra workflow on main (${links.infraWorkflow}) to apply repository labels and Grafana alert routing.`
    );
  }
  return actions;
}

export function evaluateSloReadiness(snapshot: SloSetupSnapshot): SloReadiness {
  const links = buildSloSetupLinks(snapshot.repo, snapshot.grafanaStackSlug);
  const checks = buildChecks(snapshot, links);
  const nextActions = buildNextActions(snapshot, links);
  return {
    ready: checks.every((check) => check.ok),
    checks,
    nextActions,
  };
}

export function formatSloReadinessReport(
  snapshot: SloSetupSnapshot,
  readiness: SloReadiness
): string {
  const lines = [
    `SLO Alert -> Factory Readiness (${snapshot.repo})`,
    ...readiness.checks.map((check) => {
      const tag = check.ok ? '[OK]' : '[MISSING]';
      const linkSuffix = check.link ? ` (${check.link})` : '';
      return `  ${tag} ${check.label}: ${check.detail}${linkSuffix}`;
    }),
  ];
  if (snapshot.lastInfraRun !== null) {
    const state =
      snapshot.lastInfraRun.conclusion ?? snapshot.lastInfraRun.status;
    lines.push(
      `  [INFO] Latest Infra run on main: ${state} (${snapshot.lastInfraRun.url})`
    );
  }
  if (readiness.nextActions.length > 0) {
    lines.push('', 'Next steps:');
    for (const action of readiness.nextActions) {
      lines.push(`  - ${action}`);
    }
  } else {
    lines.push('', 'Pipeline prerequisites are ready.');
  }
  return `${lines.join('\n')}\n`;
}

export function formatPatCreationGuide(
  repo: string,
  links: SloSetupLinks
): string {
  return [
    'Create a fine-grained Personal Access Token on GitHub (name, description, owner, 90d expiry, and Contents: write are prefilled):',
    `  Prefilled link:     ${links.newFineGrainedPat}`,
    `  Only remaining step: under Repository access, choose "Only select repositories" -> ${repo}`,
    '  Then click "Generate token" and paste it below.',
    '',
  ].join('\n');
}

export function formatWorkerCadenceGuide(
  repo: string,
  links: SloSetupLinks
): string {
  const lines = [
    'Factory worker cadence (for fast incident claim latency):',
    '  Schedule a recurring worker session every 5 minutes in the repo root using:',
    '    bun libs/tools-harness-ts/scripts/factory.ts prompt',
    '  - In T3 Code: run /schedule with that prompt on a 5-minute interval.',
    '  - Open SLO issues:         ' + links.sloIssues,
    '  - SLO Alert workflow runs: ' + links.sloAlertWorkflow,
    '  - Infra workflow runs:     ' + links.infraWorkflow,
  ];
  if (links.grafanaContactPoints !== null) {
    lines.push(`  - Grafana contact points:  ${links.grafanaContactPoints}`);
  }
  if (links.grafanaPolicies !== null) {
    lines.push(`  - Grafana alert policies:  ${links.grafanaPolicies}`);
  }
  lines.push(
    `  - Repository settings:     https://github.com/${repo}/settings`
  );
  return `${lines.join('\n')}\n`;
}
