import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { isJsonRecord } from '@pkgs/secret-provider-shared-ts/json-record';

export const SECRETS_CACHE_PREFIX = '.cache/secrets';
export const SECRETS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export type SecretsCacheEnv = string;

const ENV_SLUG = /^[a-z0-9][a-z0-9-]*$/;

export function isSecretsCacheEnv(value: string): boolean {
  return ENV_SLUG.test(value);
}

export type SecretsEnvs = {
  readonly all: readonly SecretsCacheEnv[];
  readonly production: readonly SecretsCacheEnv[];
};

export type SecretsCacheMeta = {
  readonly pulledAt: string;
  readonly projectId: string;
  readonly envs: readonly SecretsCacheEnv[];
};

const META_KEY = `${SECRETS_CACHE_PREFIX}/meta.json`;
function envMapKey(env: SecretsCacheEnv): string {
  if (!isSecretsCacheEnv(env)) {
    throw new Error(
      `secrets cache: ${JSON.stringify(env)} is not an environment slug (${String(ENV_SLUG)})`
    );
  }
  return `${SECRETS_CACHE_PREFIX}/${env}.json`;
}

function encodeUtf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

async function readUtf8(
  store: ObjectStore,
  key: string
): Promise<string | null> {
  const obj = await store.get(key);
  if (obj === null) return null;
  return new Response(obj.body).text();
}

export function parseInfisicalExportJson(
  raw: string
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  const trimmed = raw.trim();
  if (trimmed.length === 0) return map;
  const parsed: unknown = JSON.parse(trimmed);
  if (!Array.isArray(parsed)) return map;
  for (const item of parsed) {
    if (!isJsonRecord(item)) continue;
    const key = item['key'];
    const value = item['value'];
    if (
      typeof key === 'string' &&
      key.length > 0 &&
      typeof value === 'string'
    ) {
      map.set(key, value);
    }
  }
  return map;
}

export function mapToJsonRecord(
  map: ReadonlyMap<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of [...map.entries()].toSorted(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0
  )) {
    out[key] = value;
  }
  return out;
}

export function jsonRecordToMap(
  record: Record<string, unknown>
): ReadonlyMap<string, string> {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(record)) {
    if (typeof value === 'string') map.set(key, value);
  }
  return map;
}

export async function readSecretsCacheMap(
  store: ObjectStore,
  env: SecretsCacheEnv
): Promise<ReadonlyMap<string, string> | null> {
  const raw = await readUtf8(store, envMapKey(env));
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isJsonRecord(parsed)) return null;
    return jsonRecordToMap(parsed);
  } catch {
    return null;
  }
}

export async function writeSecretsCacheMap(
  store: ObjectStore,
  env: SecretsCacheEnv,
  map: ReadonlyMap<string, string>
): Promise<void> {
  const body = `${JSON.stringify(mapToJsonRecord(map), null, 2)}\n`;
  await store.put(envMapKey(env), encodeUtf8(body), 'application/json');
}

function parseCacheEnvList(envs: readonly unknown[]): SecretsCacheEnv[] {
  return envs.filter(
    (env): env is SecretsCacheEnv =>
      typeof env === 'string' && isSecretsCacheEnv(env)
  );
}

function parseSecretsCacheMeta(parsed: unknown): SecretsCacheMeta | null {
  if (!isJsonRecord(parsed)) return null;
  const pulledAt = parsed['pulledAt'];
  const projectId = parsed['projectId'];
  const envs = parsed['envs'];
  if (typeof pulledAt !== 'string' || typeof projectId !== 'string') {
    return null;
  }
  if (!Array.isArray(envs)) return null;
  const cacheEnvs = parseCacheEnvList(envs);
  if (cacheEnvs.length === 0) return null;
  return { pulledAt, projectId, envs: cacheEnvs };
}

export async function readSecretsCacheMeta(
  store: ObjectStore
): Promise<SecretsCacheMeta | null> {
  const raw = await readUtf8(store, META_KEY);
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parseSecretsCacheMeta(parsed);
  } catch {
    return null;
  }
}

export async function writeSecretsCacheMeta(
  store: ObjectStore,
  meta: SecretsCacheMeta
): Promise<void> {
  const body = `${JSON.stringify(meta, null, 2)}\n`;
  await store.put(META_KEY, encodeUtf8(body), 'application/json');
}

export function isSecretsCacheStale(
  meta: SecretsCacheMeta,
  nowMs: number,
  ttlMs: number = SECRETS_CACHE_TTL_MS
): boolean {
  const pulledMs = Date.parse(meta.pulledAt);
  if (Number.isNaN(pulledMs)) return true;
  return nowMs - pulledMs > ttlMs;
}

export function mergeSecretsIntoEnv(
  base: NodeJS.ProcessEnv,
  secrets: ReadonlyMap<string, string>
): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { ...base };
  for (const [key, value] of secrets) {
    out[key] = value;
  }
  return out;
}

export function secretsCacheRelPath(env: SecretsCacheEnv): string {
  return envMapKey(env);
}

export function secretsCacheMetaRelPath(): string {
  return META_KEY;
}
