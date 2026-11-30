// @io-wall-ok — rollback entry; Node built-ins only.
/**
 * Sends all of production's traffic back to an earlier Worker version with
 * one Cloudflare API call. It imports nothing from the workspace and needs no
 * install, so it works when `main` itself is broken: Release's rollback job
 * checks out only this file and the env file, and Node runs it as TypeScript.
 *
 *   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… PRODUCT_IDENTITY_JSON=… \
 *     node libs/infra-server-ts/scripts/rollback.ts [<version-id>]
 *
 * With no id it picks the newest earlier version that was never itself rolled
 * back: a version followed by a `rollback` deployment failed, so two rollbacks
 * in a row never land on the version the first one left.
 */
import { appendFileSync, readFileSync } from 'node:fs';

const API = 'https://api.cloudflare.com/client/v4';
const VERSION_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MESSAGE = 'workers/message';

export type Deployment = {
  readonly created_on: string;
  readonly versions: readonly {
    readonly version_id: string;
    readonly percentage: number;
  }[];
  readonly annotations?: Readonly<Record<string, string>>;
};

/** One Cloudflare API request; returns the response's `result`. */
export type CloudflareCall = (
  method: 'GET' | 'POST',
  path: string,
  body?: unknown
) => Promise<unknown>;

/** The version serving most of `deployment`'s traffic. */
export function liveVersion(deployment: Deployment): string | undefined {
  return [...deployment.versions].sort((a, b) => b.percentage - a.percentage)[0]
    ?.version_id;
}

/** True for a deployment a rollback made, by hand or after a failed smoke check. */
export function isRollback(deployment: Deployment): boolean {
  return /^rollback\b/i.test(deployment.annotations?.[MESSAGE] ?? '');
}

/**
 * The version to roll back to: the newest one other than the live version
 * that no rollback ever moved away from. `undefined` when there is none.
 */
export function rollbackTarget(
  deployments: readonly Deployment[]
): string | undefined {
  const ordered = [...deployments].sort((a, b) =>
    a.created_on.localeCompare(b.created_on)
  );
  const live = ordered.map(liveVersion);
  const current = live.at(-1);
  const abandoned = new Set<string | undefined>();
  ordered.forEach((deployment, index) => {
    if (index > 0 && isRollback(deployment)) abandoned.add(live[index - 1]);
  });
  return live.findLast(
    (id) => id !== undefined && id !== current && !abandoned.has(id)
  );
}

export type RollbackResult = {
  readonly from: string | undefined;
  readonly to: string;
};

/** Deploys `versionId` (or the computed target) at 100%, atomically. */
export async function rollback(options: {
  readonly call: CloudflareCall;
  readonly accountId: string;
  readonly workerName: string;
  readonly versionId?: string;
}): Promise<RollbackResult> {
  const path = `/accounts/${options.accountId}/workers/scripts/${options.workerName}/deployments`;
  const listed = (await options.call('GET', path)) as {
    readonly deployments?: readonly Deployment[];
  };
  const deployments = listed.deployments ?? [];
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
  await options.call('POST', path, {
    strategy: 'percentage',
    versions: [{ version_id: to, percentage: 100 }],
    annotations: { [MESSAGE]: `rollback from ${from ?? 'none'} to ${to}` },
  });
  return { from, to };
}

/** Expands `{namespace}` and `{domain}` from the product identity. */
export function productTargets(
  envFileJson: string,
  identityJson: string
): { readonly workerName: string; readonly healthUrl: string } {
  const env = JSON.parse(envFileJson) as {
    worker: { name: string };
    hosts: { apex: string };
  };
  const identity = JSON.parse(identityJson) as {
    brand: { domain: string };
    technical: { namespace: string };
  };
  const expand = (value: string) =>
    value
      .replaceAll('{namespace}', identity.technical.namespace)
      .replaceAll('{domain}', identity.brand.domain);
  return {
    workerName: expand(env.worker.name),
    healthUrl: `https://${expand(env.hosts.apex)}/api/health`,
  };
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function cloudflare(token: string): CloudflareCall {
  return async (method, path, body) => {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      result?: unknown;
      errors?: unknown;
    };
    if (!response.ok || json.success === false) {
      throw new Error(
        `Cloudflare ${method} ${path} answered ${String(response.status)}: ${JSON.stringify(json.errors ?? json).slice(0, 500)}`
      );
    }
    return json.result;
  };
}

async function healthy(url: string): Promise<boolean> {
  for (let attempt = 0; attempt < 15; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const body = (await response.json()) as { status?: unknown };
      if (response.status === 200 && body.status === 'ok') return true;
    } catch {
      // not answering yet
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return false;
}

async function main(): Promise<void> {
  const envFile = new URL(
    '../../infra-shared-ts/tofu/envs/prd.tfvars.json',
    import.meta.url
  );
  const { workerName, healthUrl } = productTargets(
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
  console.log(lines.join('\n'));
  const ok = await healthy(healthUrl);
  lines.push(`- ${healthUrl}: ${ok ? 'ok' : 'NOT ok'}`);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `${lines.join('\n')}\n`);
  if (!ok) {
    throw new Error(
      `rolled back to ${result.to}, but ${healthUrl} does not answer ok`
    );
  }
}

if (import.meta.main) {
  await main();
}
