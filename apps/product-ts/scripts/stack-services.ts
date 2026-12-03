// @io-wall-ok clock timers filesystem process

import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { renameReplacing } from '@pkgs/fs-server-ts/rename-replacing';
import type { LocalAdminIdentity } from './local-admin-accounts';
import type { StackPlan } from './stack-plan';

export type StackServices = {
  readonly postgres: { readonly databaseUrl: string };
  readonly openai: { readonly url: string };
  readonly s3: { readonly endpoint: string };
  readonly observability: {
    readonly collectorUrl: string;
    readonly logsUrl: string;
    readonly metricsUrl: string;
    readonly traceDir: string | null;
    readonly tempoUrl: string | null;
    readonly grafanaUrl: string | null;
  };
  readonly idp: {
    readonly adminIdentities: readonly LocalAdminIdentity[];
    readonly google: string;
    readonly apple: string;
    readonly apiEnv: Readonly<Record<string, string>>;
  };
  readonly billing: { readonly origin: string; readonly webhookSecret: string };
  readonly server: {
    readonly apiOrigin: string;
    readonly nodes: readonly { readonly id: string; readonly origin: string }[];
  };
  readonly population: { readonly workers: number };
  readonly web: { readonly origin: string };
};

export type ServiceName = keyof StackServices;

export const SERVICE_NAMES = [
  'postgres',
  'openai',
  's3',
  'observability',
  'idp',
  'billing',
  'server',
  'population',
  'web',
] as const satisfies readonly ServiceName[];

type Published<T> =
  | { readonly state: 'ready'; readonly value: T }
  | { readonly state: 'off' }
  | { readonly state: 'failed'; readonly reason: string };

const WAIT_MS = 300_000;
const POLL_MS = 100;

function servicePath(plan: StackPlan, name: ServiceName): string {
  return join(plan.dataDir, 'services', `${name}.json`);
}

function publish<K extends ServiceName>(
  plan: StackPlan,
  name: K,
  published: Published<StackServices[K]>
): void {
  const path = servicePath(plan, name);
  mkdirSync(join(plan.dataDir, 'services'), { recursive: true });
  const temp = `${path}.${String(process.pid)}.tmp`;
  writeFileSync(temp, JSON.stringify(published), 'utf8');
  renameReplacing(temp, path);
}

export function publishReady<K extends ServiceName>(
  plan: StackPlan,
  name: K,
  value: StackServices[K]
): void {
  publish(plan, name, { state: 'ready', value });
}

export function publishOff(plan: StackPlan, name: ServiceName): void {
  publish(plan, name, { state: 'off' });
}

export function publishFailed(
  plan: StackPlan,
  name: ServiceName,
  reason: string
): void {
  publish(plan, name, { state: 'failed', reason });
}

export function withdrawService(plan: StackPlan, name: ServiceName): void {
  rmSync(servicePath(plan, name), { force: true });
}

export function withdrawAllServices(dataDir: string): void {
  removeTree(join(dataDir, 'services'));
}

export async function awaitService<K extends ServiceName>(
  plan: StackPlan,
  name: K,
  timeoutMs = WAIT_MS
): Promise<StackServices[K] | null> {
  const path = servicePath(plan, name);
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(path)) {
    if (Date.now() >= deadline) {
      throw new Error(`timed out waiting for ${name} to start`);
    }
    await Bun.sleep(POLL_MS);
  }
  const published = JSON.parse(readFileSync(path, 'utf8')) as Published<
    StackServices[K]
  >;
  if (published.state === 'failed') {
    throw new Error(`${name} failed to start: ${published.reason}`);
  }
  return published.state === 'off' ? null : published.value;
}
