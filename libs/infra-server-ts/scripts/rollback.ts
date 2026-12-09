// @io-wall-ok timers network filesystem process environment locale

import { appendFileSync, readFileSync } from 'node:fs';
import { isReadinessBody } from '../src/canary.ts';
import { type Deployment, deploymentsOf } from '../src/cloudflare-wire.ts';
import { isRollbackMessage } from '../src/promotion.ts';
import { requireReleaseWorkflow } from '../src/release-context.ts';
import {
  RECOVERY_SMOKE_POLICY,
  ROLLBACK_READ_TIMEOUT_MS,
  ROLLBACK_SWITCH_TIMEOUT_MS,
  smokeCheck,
} from '../src/release-health.ts';
import { fieldOf, parseShape, shape, text } from '../src/wire-shape.ts';
import { writeLine } from './stdout-line.ts';

const API = 'https://api.cloudflare.com/client/v4';
const VERSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MESSAGE = 'workers/message';

export type CloudflareCall = (
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown
) => Promise<unknown>;

export function liveVersion(deployment: Deployment): string | undefined {
  return [...deployment.versions].sort((a, b) => b.percentage - a.percentage)[0]
    ?.version_id;
}

export function isRollback(deployment: Deployment): boolean {
  return isRollbackMessage(deployment.annotations?.[MESSAGE]);
}

function recordAbandoned(
  ordered: readonly Deployment[],
  live: readonly (string | undefined)[]
): ReadonlySet<string | undefined> {
  const abandoned = new Set<string | undefined>();
  for (let index = 1; index < ordered.length; index += 1) {
    const deployment = ordered[index];
    const prior = ordered[index - 1];
    if (deployment === undefined || !isRollback(deployment)) continue;
    const target = live[index];
    for (const entry of prior?.versions ?? []) {
      if (entry.version_id !== target) abandoned.add(entry.version_id);
    }
  }
  return abandoned;
}

export function rollbackTarget(
  deployments: readonly Deployment[]
): string | undefined {
  const ordered = [...deployments].sort((a, b) =>
    a.created_on.localeCompare(b.created_on)
  );
  const live = ordered.map(liveVersion);
  const current = live.at(-1);
  const abandoned = recordAbandoned(ordered, live);
  return live.findLast(
    (id) => id !== undefined && id !== current && !abandoned.has(id)
  );
}

export type RollbackResult = {
  readonly from: string | undefined;
  readonly to: string;
};

export async function rollback(options: {
  readonly call: CloudflareCall;
  readonly accountId: string;
  readonly workerName: string;
  readonly versionId?: string;
}): Promise<RollbackResult> {
  const path = `/accounts/${options.accountId}/workers/scripts/${options.workerName}/deployments`;
  const deployments = deploymentsOf(await options.call('GET', path));
  const newest = [...deployments].sort((a, b) =>
    b.created_on.localeCompare(a.created_on)
  )[0];
  const from = newest === undefined ? undefined : liveVersion(newest);
  const to = options.versionId || rollbackTarget(deployments);
  if (to === undefined) {
    throw new Error(
      `${options.workerName} has no earlier healthy version to roll back to; pass a version id`
    );
  }
  if (!VERSION_ID.test(to)) {
    throw new Error(`'${to}' is not a Worker version id`);
  }
  if (to === from) {
    throw new Error(`${to} is already live on ${options.workerName}`);
  }
  await options.call('POST', `${path}?force=true`, {
    strategy: 'percentage',
    versions: [{ version_id: to, percentage: 100 }],
    annotations: { [MESSAGE]: `rollback from ${from ?? 'none'} to ${to}` },
  });
  return { from, to };
}

const productEnvShape = shape({
  worker: shape({ name: text }),
  hosts: shape({ apex: text, api: text }),
});

const identityShape = shape({
  brand: shape({ domain: text }),
  technical: shape({ namespace: text }),
});

export function productTargets(
  envFileJson: string,
  identityJson: string
): { readonly workerName: string; readonly healthUrls: readonly string[] } {
  const env = parseShape(
    productEnvShape,
    JSON.parse(envFileJson),
    'prd environment file'
  );
  const identity = parseShape(
    identityShape,
    JSON.parse(identityJson),
    'PRODUCT_IDENTITY_JSON'
  );
  const expand = (value: string) =>
    value
      .replaceAll('{namespace}', identity.technical.namespace)
      .replaceAll('{domain}', identity.brand.domain);
  return {
    workerName: expand(env.worker.name),
    healthUrls: [env.hosts.apex, env.hosts.api].map(
      (host) => `https://${expand(host)}/api/health/ready`
    ),
  };
}

export function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

export function cloudflare(token: string): CloudflareCall {
  return async (method, path, body) => {
    const timeout =
      method === 'GET' ? ROLLBACK_READ_TIMEOUT_MS : ROLLBACK_SWITCH_TIMEOUT_MS;
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(timeout),
    });
    const json: unknown = await response.json().catch(() => ({}));
    if (!response.ok || fieldOf(json, 'success') === false) {
      const details = fieldOf(json, 'errors') ?? json;
      throw new Error(
        `Cloudflare ${method} ${path} answered ${String(response.status)}: ${JSON.stringify(details).slice(0, 500)}`
      );
    }
    return fieldOf(json, 'result');
  };
}

export async function healthy(
  url: string,
  timeoutMs: number
): Promise<boolean> {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status !== 200) return false;
    const body: unknown = await response.json();
    if (url.endsWith('/api/health/ready')) return isReadinessBody(body);
    return isReadinessBody(body) || fieldOf(body, 'status') === 'ok';
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  requireReleaseWorkflow(process.env);
  const envFile = new URL(
    '../../infra-shared-ts/tofu/envs/prd.tfvars.json',
    import.meta.url
  );
  const { workerName, healthUrls } = productTargets(
    readFileSync(envFile, 'utf8'),
    required('PRODUCT_IDENTITY_JSON')
  );
  const requested = (process.argv[2] ?? process.env['VERSION_ID'] ?? '').trim();
  const result = await rollback({
    call: cloudflare(required('CLOUDFLARE_API_TOKEN')),
    accountId: required('CLOUDFLARE_ACCOUNT_ID'),
    workerName,
    ...(requested ? { versionId: requested } : {}),
  });
  const lines = [
    `### Rolled back ${workerName}`,
    '',
    `- From: \`${result.from ?? 'none'}\``,
    `- To: \`${result.to}\``,
  ];
  writeLine(lines.join('\n'));
  const failed = await smokeCheck(
    {
      probe: healthy,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    healthUrls,
    RECOVERY_SMOKE_POLICY
  );
  for (const url of healthUrls) {
    lines.push(`- ${url}: ${failed.includes(url) ? 'NOT ok' : 'ok'}`);
  }
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `${lines.join('\n')}\n`);
  if (failed.length > 0) {
    throw new Error(
      `rolled back to ${result.to}, but ${failed.join(', ')} does not answer ok`
    );
  }
}

if (import.meta.main) {
  await main();
}
