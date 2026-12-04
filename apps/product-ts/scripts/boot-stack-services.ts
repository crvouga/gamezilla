// @io-wall-ok clock random network filesystem environment

import type { ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  createServer as createStripeServer,
  type StripeServer,
} from '@crvouga/mockingbird-service-stripe/server';
import { PLUS_MEMBERSHIP_OFFER } from '@libs/billing-shared-ts/plus-membership-offer';
import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';
import { STACK_BILLING_TEST_KEY } from '@libs/sub-shared-ts/harness-constants';
import { MEMBERSHIP_PROVIDER_MODULES } from '@pkgs/billing-providers-server-ts/billing-providers';
import { membershipCallbackPath } from '@pkgs/billing-root-shared-ts/providers';
import { STRIPE_MEMBERSHIP_PROVIDER } from '@pkgs/billing-stripe-server-ts/provider-module';
import { STRIPE_PROVIDER } from '@pkgs/billing-stripe-server-ts/stripe-membership';
import {
  StripeBindingKeys,
  StripeSecretKeys,
} from '@pkgs/billing-stripe-shared-ts/secret-keys';
import { spawnOwned as spawn } from '@pkgs/dev-owner-server-ts/dev-owner-spawn';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import {
  plannedPort,
  reservePort,
  waitForApiBooted,
  waitForHttp,
} from './free-port';
import { localApiEnv } from './local-api-env';
import { localProcessEnv } from './local-process-env';
import { isolatedSharedDataEnv } from './local-shared-data-env';
import { mockingbirdSqliteFile } from './mockingbird-sqlite';
import {
  expectChildExit,
  observeChildFailures,
  waitForChildDiagnostics,
} from './process-observability';
import type { StackOptions } from './stack-options';
import type { IdpState } from './start-idps';

export const REPO_ROOT = join(import.meta.dir, '../../..');
const PRODUCT_DEV_ARGS = [
  'run',
  '--cwd',
  'apps/product-ts',
  'vite',
  '--',
  '--host',
  '127.0.0.1',
] as const;

function nodeId(index: number): string {
  return `api-${String.fromCharCode(97 + index)}`;
}

export type BillingProvider = {
  readonly server: StripeServer;
  readonly webhookSecret: string;
};

export async function startBillingProvider(args: {
  readonly apiOrigin: string;
  readonly port: number;
  readonly dataDir: string;
}): Promise<BillingProvider> {
  const server = await createStripeServer({
    port: args.port,
    sqlite: mockingbirdSqliteFile(join(args.dataDir, 'billing.sqlite')),
    accounts: [{ id: 'acct_localhost_stack', keys: [STACK_BILLING_TEST_KEY] }],
  });
  const bindings: Readonly<Record<string, string>> = {
    [StripeSecretKeys.secretKey]: STACK_BILLING_TEST_KEY,
    [StripeBindingKeys.apiOrigin]: server.url,
  };
  await STRIPE_MEMBERSHIP_PROVIDER.reconcile?.({
    readSecret: (name) => Promise.resolve(bindings[name] ?? null),
    offer: PLUS_MEMBERSHIP_OFFER,
    now: () => Date.now(),
    fetch: (input, init) => fetch(input, init),
    callbackUrl: `${args.apiOrigin}${membershipCallbackPath(PLUS_MEMBERSHIP_OFFER, STRIPE_PROVIDER)}`,
    log: createLogger({
      name: 'localhost-stack:billing',
      now: () => Date.now(),
    }),
  });
  const endpoint = server.runtime.instance().apiWebhookEndpoints()[0];
  if (endpoint === undefined) {
    await server.close();
    throw new Error('billing: reconcile left the simulated Stripe no webhook');
  }
  return { server, webhookSecret: endpoint.secret };
}

const childLog = createLogger({
  name: 'localhost-stack:child',
  now: () => Date.now(),
});

function waitForChildExit(child: ChildProcess): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  child.once('error', reject);
  child.once('exit', (code, signal) => {
    if (code === 0) {
      resolve();
      return;
    }
    reject(
      new Error(
        `child exited with ${signal === null ? `code ${String(code)}` : signal}`
      )
    );
  });
  return promise;
}

export async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    await waitForChildDiagnostics(child);
    return;
  }
  expectChildExit(child);
  const exited = waitForChildExit(child).catch(() => undefined);
  try {
    child.kill('SIGTERM');
  } catch (error) {
    childLog.warn('child could not be signalled', { error: String(error) });
  }
  await exited;
  await waitForChildDiagnostics(child);
}

function startApiNode(args: {
  readonly dataDir: string;
  readonly instanceId: string;
  readonly id: string;
  readonly port: number;
  readonly apiOrigin: string;
  readonly idpEnv: Readonly<Record<string, string>>;
  readonly billing: BillingBinding;
  readonly webOrigin: string | null;
  readonly infraEnv: Readonly<Record<string, string>>;
  readonly roomServiceToken: string;
}): ChildProcess {
  const child = spawn(
    'bun',
    ['--no-env-file', 'run', 'apps/product-api-ts/scripts/serve-api-node.ts'],
    {
      cwd: REPO_ROOT,
      stdio: ['inherit', 'inherit', 'pipe'],
      env: {
        ...localApiEnv(process.env),
        ...args.infraEnv,
        ...args.idpEnv,
        API_NODE_ID: args.id,
        API_NODE_PORT: String(args.port),
        LOCAL_ROOM_SERVICE_TOKEN: args.roomServiceToken,
        API_URL: args.apiOrigin,
        ...Object.fromEntries(
          MEMBERSHIP_PROVIDER_MODULES.flatMap((module) =>
            module.secrets.map((secret) => [secret.name, ''])
          )
        ),
        BILLING_PROVIDER: STRIPE_PROVIDER,
        [StripeSecretKeys.secretKey]: STACK_BILLING_TEST_KEY,
        [StripeSecretKeys.webhookSecret]: args.billing.webhookSecret,
        [StripeBindingKeys.apiOrigin]: args.billing.origin,
        WEB_CLIENT_ORIGIN: args.webOrigin ?? '',
      },
    }
  );
  observeChildFailures(child, args, `${NAMESPACE}-api-${args.id}`);
  return child;
}

export async function startWeb(args: {
  readonly dataDir: string;
  readonly instanceId: string;
  readonly origin: string;
  readonly apiOrigin: string;
  readonly frozen: boolean;
  readonly testHooks: boolean;
}): Promise<ChildProcess> {
  const child = spawn('bun', PRODUCT_DEV_ARGS, {
    cwd: REPO_ROOT,
    stdio: ['inherit', 'inherit', 'pipe'],
    env: {
      ...localProcessEnv(process.env),
      LOCALHOST_STACK: '1',
      VITE_PORT: new URL(args.origin).port,
      VITE_API_URL: args.apiOrigin,
      VITE_LOCAL_PREVIEW_API_ORIGIN: args.apiOrigin,
      ...(args.frozen ? { PRODUCT_DEV_FROZEN: '1' } : {}),
      ...(args.testHooks ? { VITE_TEST_HOOKS: '1' } : {}),
    },
  });
  observeChildFailures(child, args, `${NAMESPACE}-web`);
  await waitForHttp(`${args.origin}/`);
  return child;
}

export function resolveIdpState(
  options: StackOptions,
  dataDir: string
): IdpState {
  if (options.idpStateMode === 'memory') return { mode: 'memory', path: null };
  if (options.idpStateMode === 'instance') {
    return { mode: 'instance', path: join(dataDir, 'idp.sqlite') };
  }
  const path = options.idpStatePath;
  if (path === null) throw new Error('idp state path mode without a path');
  mkdirSync(dirname(path), { recursive: true });
  return { mode: 'path', path };
}

export type ApiTier = {
  readonly children: ChildProcess[];
  readonly backends: { readonly id: string; readonly origin: string }[];
};

export type BillingBinding = {
  readonly origin: string;
  readonly webhookSecret: string;
};

export async function startApiTier(args: {
  readonly sharedDataBindings?: Readonly<Record<string, string>>;
  readonly dataDir: string;
  readonly options: StackOptions;
  readonly apiOrigin: string;
  readonly idpEnv: Readonly<Record<string, string>>;
  readonly billing: BillingBinding;
  readonly webOrigin: string | null;
  readonly infraEnv: Readonly<Record<string, string>>;
  readonly nodeDatabaseUrl?: string | undefined;
  readonly syntheticPopulationSecrets: Readonly<Record<string, string>>;
  readonly ports?: readonly number[] | undefined;
}): Promise<ApiTier> {
  const sharedDataEnv =
    args.sharedDataBindings ?? isolatedSharedDataEnv(args.infraEnv);
  const roomServiceToken = crypto.randomUUID();
  writeFileSync(join(args.dataDir, 'room-service.token'), roomServiceToken, {
    mode: 0o600,
  });
  const children: ChildProcess[] = [];
  const backends: { readonly id: string; readonly origin: string }[] = [];
  for (let index = 0; index < args.options.apiNodes; index += 1) {
    const planned = args.ports?.[index];
    const reservation =
      planned === undefined ? reservePort() : plannedPort(planned);
    await reservation.release();
    const id = nodeId(index);
    children.push(
      startApiNode({
        dataDir: args.dataDir,
        instanceId: args.options.instanceId,
        id,
        port: reservation.port,
        apiOrigin: args.apiOrigin,
        idpEnv: args.idpEnv,
        billing: args.billing,
        webOrigin: args.webOrigin,
        infraEnv: {
          ...args.infraEnv,
          ...args.syntheticPopulationSecrets,
          ...sharedDataEnv,
          ...(args.nodeDatabaseUrl === undefined
            ? {}
            : { DATABASE_URL: args.nodeDatabaseUrl }),
        },
        roomServiceToken,
      })
    );
    backends.push({
      id,
      origin: `http://127.0.0.1:${String(reservation.port)}`,
    });
  }
  for (const backend of backends) {
    await waitForHttp(`${backend.origin}/api/health`, 90_000);
    await waitForApiBooted(backend.origin);
  }
  return { children, backends };
}
