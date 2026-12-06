// @io-wall-ok timers filesystem process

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
import {
  requireArray,
  requireNumber,
  requireRecord,
  requireString,
} from './json-shape';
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

export type ServiceTiming = {
  readonly durationMs: number;
  readonly readyAtMs: number;
};

type Published<T> =
  | {
      readonly state: 'ready';
      readonly value: T;
      readonly durationMs?: number;
      readonly readyAtMs?: number;
    }
  | { readonly state: 'off' }
  | { readonly state: 'failed'; readonly reason: string };

const WAIT_MS = 300_000;
const POLL_MS = 25;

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
  value: StackServices[K],
  timing?: ServiceTiming
): void {
  publish(plan, name, {
    state: 'ready',
    value,
    ...(timing ?? {}),
  });
}

export function readServiceTimings(
  plan: StackPlan
): Readonly<Record<string, number>> {
  const timings: Record<string, number> = {};
  for (const name of SERVICE_NAMES) {
    const path = servicePath(plan, name);
    if (!existsSync(path)) continue;
    try {
      const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
      const record = requireRecord(parsed, `${name} service`);
      if (typeof record['durationMs'] === 'number') {
        timings[name] = record['durationMs'];
      }
    } catch {
      continue;
    }
  }
  return timings;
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
  const maxPolls = Math.ceil(timeoutMs / POLL_MS);
  for (let poll = 0; poll < maxPolls && !existsSync(path); poll++) {
    await Bun.sleep(POLL_MS);
  }
  if (!existsSync(path)) {
    throw new Error(`timed out waiting for ${name} to start`);
  }
  const published = readPublished(
    JSON.parse(readFileSync(path, 'utf8')),
    readers[name]
  );
  if (published.state === 'failed') {
    throw new Error(`${name} failed to start: ${published.reason}`);
  }
  return published.state === 'off' ? null : published.value;
}

type Reader<T> = (value: unknown) => T;

function readPublished<T>(value: unknown, readValue: Reader<T>): Published<T> {
  const record = requireRecord(value, 'a published service');
  const state = record['state'];
  if (state === 'off') return { state: 'off' };
  if (state === 'failed') {
    return {
      state: 'failed',
      reason: requireString(record['reason'], 'a failure reason'),
    };
  }
  if (state === 'ready') {
    return { state: 'ready', value: readValue(record['value']) };
  }
  throw new Error(`unknown published service state ${String(state)}`);
}

function readNullableString(value: unknown, what: string): string | null {
  return value === null ? null : requireString(value, what);
}

function readStringMap(value: unknown, what: string): Record<string, string> {
  return Object.fromEntries(
    Object.entries(requireRecord(value, what)).map(([key, entry]) => [
      key,
      requireString(entry, `${what} ${key}`),
    ])
  );
}

function readAdminIdentity(value: unknown): LocalAdminIdentity {
  const row = requireRecord(value, 'a local admin identity');
  const provider = row['provider'];
  if (provider !== 'google' && provider !== 'apple') {
    throw new Error(`unknown local admin provider ${String(provider)}`);
  }
  return {
    provider,
    providerUserId: requireString(row['providerUserId'], 'providerUserId'),
    email: requireString(row['email'], 'email'),
    name: requireString(row['name'], 'name'),
  };
}

function readNode(value: unknown): {
  readonly id: string;
  readonly origin: string;
} {
  const row = requireRecord(value, 'a server node');
  return {
    id: requireString(row['id'], 'a server node id'),
    origin: requireString(row['origin'], 'a server node origin'),
  };
}

const readers: {
  readonly [K in ServiceName]: Reader<StackServices[K]>;
} = {
  postgres: (value) => {
    const row = requireRecord(value, 'postgres');
    return {
      databaseUrl: requireString(row['databaseUrl'], 'databaseUrl'),
    };
  },
  openai: (value) => {
    const row = requireRecord(value, 'openai');
    return { url: requireString(row['url'], 'url') };
  },
  s3: (value) => {
    const row = requireRecord(value, 's3');
    return { endpoint: requireString(row['endpoint'], 'endpoint') };
  },
  observability: (value) => {
    const row = requireRecord(value, 'observability');
    return {
      collectorUrl: requireString(row['collectorUrl'], 'collectorUrl'),
      logsUrl: requireString(row['logsUrl'], 'logsUrl'),
      metricsUrl: requireString(row['metricsUrl'], 'metricsUrl'),
      traceDir: readNullableString(row['traceDir'], 'traceDir'),
      tempoUrl: readNullableString(row['tempoUrl'], 'tempoUrl'),
      grafanaUrl: readNullableString(row['grafanaUrl'], 'grafanaUrl'),
    };
  },
  idp: (value) => {
    const row = requireRecord(value, 'idp');
    return {
      adminIdentities: requireArray(
        row['adminIdentities'],
        'adminIdentities'
      ).map(readAdminIdentity),
      google: requireString(row['google'], 'google'),
      apple: requireString(row['apple'], 'apple'),
      apiEnv: readStringMap(row['apiEnv'], 'apiEnv'),
    };
  },
  billing: (value) => {
    const row = requireRecord(value, 'billing');
    return {
      origin: requireString(row['origin'], 'origin'),
      webhookSecret: requireString(row['webhookSecret'], 'webhookSecret'),
    };
  },
  server: (value) => {
    const row = requireRecord(value, 'server');
    return {
      apiOrigin: requireString(row['apiOrigin'], 'apiOrigin'),
      nodes: requireArray(row['nodes'], 'nodes').map(readNode),
    };
  },
  population: (value) => {
    const row = requireRecord(value, 'population');
    return { workers: requireNumber(row['workers'], 'workers') };
  },
  web: (value) => {
    const row = requireRecord(value, 'web');
    return { origin: requireString(row['origin'], 'origin') };
  },
};
