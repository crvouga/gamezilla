// @io-wall-ok filesystem network
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  classifyDispatchProbeStatus,
  type ProbeResult,
  SLO_SETUP_SPEC,
  type SloSetupSnapshot,
  type WorkflowRunSummary,
} from './factory-slo-setup-model';
import { runExec, runInteractive } from './mobile-release-setup-io';

export const REPO_ROOT = resolve(import.meta.dir, '../../..');

function asObject(value: unknown): Readonly<Record<string, unknown>> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return Object.fromEntries(Object.entries(value));
}

export function readGrafanaStackSlug(repoRoot = REPO_ROOT): string | null {
  const path = join(repoRoot, 'libs/infra-shared-ts/tofu/global.tfvars.json');
  if (!existsSync(path)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const grafana = asObject(asObject(parsed)?.['grafana']);
    const slug = grafana?.['stack_slug'];
    return typeof slug === 'string' && slug.trim().length > 0
      ? slug.trim()
      : null;
  } catch {
    return null;
  }
}

function listGhNames(args: readonly string[]): ReadonlySet<string> {
  const res = runExec(['gh', ...args]);
  if (!res.ok || res.stdout.length === 0) return new Set();
  try {
    const parsed: unknown = JSON.parse(res.stdout);
    if (!Array.isArray(parsed)) return new Set();
    const names = new Set<string>();
    for (const item of parsed) {
      const name = asObject(item)?.['name'];
      if (typeof name === 'string') names.add(name);
    }
    return names;
  } catch {
    return new Set();
  }
}

function readLatestInfraRun(repo: string): WorkflowRunSummary | null {
  const res = runExec([
    'gh',
    'run',
    'list',
    '--repo',
    repo,
    '--workflow',
    SLO_SETUP_SPEC.infraWorkflowFile,
    '--branch',
    'main',
    '--limit',
    '1',
    '--json',
    'status,conclusion,url',
  ]);
  if (!res.ok || res.stdout.length === 0) return null;
  try {
    const parsed: unknown = JSON.parse(res.stdout);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const first = asObject(parsed[0]);
    const status = first?.['status'];
    const conclusion = first?.['conclusion'];
    const url = first?.['url'];
    if (typeof status !== 'string' || typeof url !== 'string') return null;
    return {
      status,
      conclusion: typeof conclusion === 'string' ? conclusion : null,
      url,
    };
  } catch {
    return null;
  }
}

export function readSloSetupSnapshot(
  repo: string,
  repoRoot = REPO_ROOT
): SloSetupSnapshot {
  const productionEnvExists = runExec([
    'gh',
    'api',
    `repos/${repo}/environments/${SLO_SETUP_SPEC.productionEnv}`,
  ]).ok;
  const secrets = productionEnvExists
    ? listGhNames([
        'secret',
        'list',
        '--repo',
        repo,
        '--env',
        SLO_SETUP_SPEC.productionEnv,
        '--json',
        'name',
      ])
    : new Set<string>();
  const workflowOnMain = runExec([
    'gh',
    'api',
    `repos/${repo}/contents/${SLO_SETUP_SPEC.alertWorkflowPath}?ref=main`,
  ]).ok;
  const existingLabels = listGhNames([
    'label',
    'list',
    '--repo',
    repo,
    '--limit',
    '200',
    '--json',
    'name',
  ]);
  const missingLabels = SLO_SETUP_SPEC.requiredLabels.filter(
    (name) => !existingLabels.has(name)
  );
  const pushRes = runExec([
    'gh',
    'api',
    `repos/${repo}`,
    '--jq',
    '.permissions.push',
  ]);
  return {
    repo,
    grafanaStackSlug: readGrafanaStackSlug(repoRoot),
    productionEnvExists,
    dispatchSecretSet: secrets.has(SLO_SETUP_SPEC.dispatchSecretName),
    workflowOnMain,
    missingLabels,
    lastInfraRun: readLatestInfraRun(repo),
    factoryCanPush: pushRes.ok && pushRes.stdout === 'true',
  };
}

export async function probeDispatchToken(
  repo: string,
  token: string
): Promise<ProbeResult> {
  try {
    const response = await fetch(
      `https://api.github.com/repos/${repo}/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token.trim()}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
          'User-Agent': 'gamezilla-factory-slo-setup',
        },
        body: JSON.stringify({
          event_type: SLO_SETUP_SPEC.probeEventType,
          client_payload: {},
        }),
      }
    );
    return classifyDispatchProbeStatus(response.status, repo);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message: `Network error while probing GitHub API: ${detail}`,
    };
  }
}

export function triggerInfraWorkflow(repo: string): {
  readonly ok: boolean;
  readonly stderr: string;
} {
  const res = runExec([
    'gh',
    'workflow',
    'run',
    SLO_SETUP_SPEC.infraWorkflowFile,
    '--repo',
    repo,
    '--ref',
    'main',
  ]);
  return { ok: res.ok, stderr: res.stderr };
}

export function watchLatestInfraRun(repo: string): boolean {
  const res = runExec([
    'gh',
    'run',
    'list',
    '--repo',
    repo,
    '--workflow',
    SLO_SETUP_SPEC.infraWorkflowFile,
    '--branch',
    'main',
    '--limit',
    '1',
    '--json',
    'databaseId',
    '--jq',
    '.[0].databaseId',
  ]);
  if (!res.ok || res.stdout.length === 0) return false;
  return runInteractive([
    'gh',
    'run',
    'watch',
    res.stdout,
    '--repo',
    repo,
    '--exit-status',
  ]);
}
