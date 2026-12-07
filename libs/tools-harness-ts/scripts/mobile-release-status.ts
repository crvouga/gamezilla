#!/usr/bin/env bun
// @io-wall-ok process
import {
  evaluateMobileReadiness,
  formatReadinessReport,
  type GitHubEnvironmentState,
  MOBILE_RELEASE_SPEC,
  type MobileReadinessSnapshot,
  parseMobileIdentityJson,
} from './mobile-release-config';

type GhResult = { readonly ok: boolean; readonly stdout: string };

function asMap(value: unknown): Map<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  return new Map(Object.entries(value));
}

function runGh(args: readonly string[]): GhResult {
  const res = Bun.spawnSync(['gh', ...args], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    ok: res.exitCode === 0,
    stdout: res.stdout.toString('utf8').trim(),
  };
}

export function resolveGitHubRepo(): string {
  const res = runGh([
    'repo',
    'view',
    '--json',
    'nameWithOwner',
    '--jq',
    '.nameWithOwner',
  ]);
  if (!res.ok || res.stdout.length === 0) {
    throw new Error(
      'Unable to determine GitHub repository. Run `gh auth login` first.'
    );
  }
  return res.stdout;
}

function listNames(args: readonly string[]): ReadonlySet<string> {
  const res = runGh(args);
  if (!res.ok || res.stdout.length === 0) return new Set();
  const parsed: unknown = JSON.parse(res.stdout);
  if (!Array.isArray(parsed)) return new Set();
  const names = new Set<string>();
  for (const item of parsed) {
    const map = asMap(item);
    const name = map?.get('name');
    if (typeof name === 'string') names.add(name);
  }
  return names;
}

function hasMainOnlyPolicy(rawPoliciesJson: string): boolean {
  const root = asMap(JSON.parse(rawPoliciesJson));
  const policies = root?.get('branch_policies');
  if (!Array.isArray(policies) || policies.length !== 1) return false;
  return asMap(policies[0])?.get('name') === 'main';
}

function readEnvironmentState(
  repo: string,
  envName: string
): GitHubEnvironmentState {
  const envRes = runGh(['api', `repos/${repo}/environments/${envName}`]);
  if (!envRes.ok) {
    return {
      exists: false,
      mainOnlyPolicy: false,
      adminsBypass: false,
      variables: new Set(),
      secrets: new Set(),
    };
  }
  const envMap = asMap(JSON.parse(envRes.stdout));
  const policyRes = runGh([
    'api',
    `repos/${repo}/environments/${envName}/deployment-branch-policies`,
  ]);
  return {
    exists: true,
    mainOnlyPolicy: policyRes.ok && hasMainOnlyPolicy(policyRes.stdout),
    adminsBypass: envMap?.get('can_admins_bypass') === true,
    variables: listNames([
      'variable',
      'list',
      '--repo',
      repo,
      '--env',
      envName,
      '--json',
      'name',
    ]),
    secrets: listNames([
      'secret',
      'list',
      '--repo',
      repo,
      '--env',
      envName,
      '--json',
      'name',
    ]),
  };
}

export function readRawProductIdentity(repo: string): string | null {
  const res = runGh([
    'variable',
    'get',
    'PRODUCT_IDENTITY_JSON',
    '--repo',
    repo,
  ]);
  return res.ok && res.stdout.length > 0 ? res.stdout : null;
}

export function readMobileReadinessSnapshot(repo = resolveGitHubRepo()): {
  readonly repo: string;
  readonly snapshot: MobileReadinessSnapshot;
} {
  const rawIdentity = readRawProductIdentity(repo);
  let identity = null;
  let identityError: string | undefined;
  if (rawIdentity === null) {
    identityError = 'PRODUCT_IDENTITY_JSON repository variable is missing';
  } else {
    try {
      identity = parseMobileIdentityJson(rawIdentity);
    } catch (error) {
      identityError = error instanceof Error ? error.message : String(error);
    }
  }
  return {
    repo,
    snapshot: {
      identity,
      identityError,
      mobileInternal: readEnvironmentState(
        repo,
        MOBILE_RELEASE_SPEC.envs.internal
      ),
      mobileProduction: readEnvironmentState(
        repo,
        MOBILE_RELEASE_SPEC.envs.production
      ),
      production: readEnvironmentState(
        repo,
        MOBILE_RELEASE_SPEC.envs.webProduction
      ),
      repoVariables: listNames([
        'variable',
        'list',
        '--repo',
        repo,
        '--json',
        'name',
      ]),
    },
  };
}

if (import.meta.main) {
  const args = new Set(process.argv.slice(2));
  const { repo, snapshot } = readMobileReadinessSnapshot();
  const report = evaluateMobileReadiness(snapshot);
  if (args.has('--json')) {
    process.stdout.write(`${JSON.stringify({ repo, report }, null, 2)}\n`);
  } else {
    process.stdout.write(`Mobile Release Readiness (${repo})\n\n`);
    process.stdout.write(`${formatReadinessReport(report)}\n`);
  }
  if (!args.has('--no-fail') && (!report.iosReady || !report.androidReady)) {
    process.exit(1);
  }
}
