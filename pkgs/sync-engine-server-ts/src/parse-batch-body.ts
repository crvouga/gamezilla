import {
  MAX_MUTATIONS_BATCH,
  MAX_QUERY_BATCH,
} from '@pkgs/sync-engine-shared-ts/v2';

export type QueryBatchItem = {
  readonly name: string;
  readonly params: unknown;
  readonly supportsRetryableErrors?: boolean;
  readonly lastHash?: string;
  readonly checkpoint?: string;
  readonly version?: number;
  readonly period?: string;
};

export type QueryBatchBody = {
  readonly queries: readonly QueryBatchItem[];
};

export type MutationBatchItem = {
  readonly id: string;
  readonly name: string;
  readonly args: string;
  readonly clientId: string;
  readonly seq: number;
  readonly createdAt: string;
  readonly originTraceparent: string | null;
  readonly correlation?: {
    readonly sessionId: string;
    readonly buildSha: string;
  };
};

export type MutationsBatchBody = {
  readonly mutations: readonly MutationBatchItem[];
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function optionalString(
  value: unknown
): { ok: true; value: string | undefined } | { ok: false } {
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value === 'string') return { ok: true, value };
  return { ok: false };
}

function parseQueryItem(value: unknown): QueryBatchItem | null {
  if (!isPlainObject(value)) return null;
  const name = value['name'];
  if (typeof name !== 'string' || name.length < 1) return null;
  const lastHash = optionalString(value['lastHash']);
  if (!lastHash.ok) return null;
  const checkpoint = optionalString(value['checkpoint']);
  if (!checkpoint.ok) return null;
  const period = optionalString(value['period']);
  if (!period.ok) return null;
  const version = value['version'];
  if (
    version !== undefined &&
    (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
  )
    return null;
  const item: QueryBatchItem = {
    name,
    ...(value['supportsRetryableErrors'] === true
      ? { supportsRetryableErrors: true }
      : {}),
    params: value['params'] === undefined ? {} : value['params'],
    ...(lastHash.value !== undefined ? { lastHash: lastHash.value } : {}),
    ...(checkpoint.value !== undefined ? { checkpoint: checkpoint.value } : {}),
    ...(version === undefined ? {} : { version }),
    ...(period.value === undefined ? {} : { period: period.value }),
  };
  return item;
}

export function parseQueryBatchBody(value: unknown): QueryBatchBody | null {
  if (!isPlainObject(value)) return null;
  const queries = value['queries'];
  if (
    !Array.isArray(queries) ||
    queries.length < 1 ||
    queries.length > MAX_QUERY_BATCH
  ) {
    return null;
  }
  const items: QueryBatchItem[] = [];
  for (const q of queries) {
    const item = parseQueryItem(q);
    if (item === null) return null;
    items.push(item);
  }
  return { queries: items };
}

function parseMutationItem(value: unknown): MutationBatchItem | null {
  if (!isPlainObject(value)) return null;
  const id = value['id'];
  const name = value['name'];
  const args = value['args'];
  const clientId = value['clientId'];
  const seq = value['seq'];
  const createdAt = value['createdAt'];
  const originTraceparent = value['originTraceparent'];
  const correlation = value['correlation'];
  if (typeof id !== 'string' || id.length < 1) return null;
  if (typeof name !== 'string' || name.length < 1) return null;
  if (typeof args !== 'string') return null;
  if (typeof clientId !== 'string' || clientId.length < 1) return null;
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) return null;
  if (typeof createdAt !== 'string' || createdAt.length < 1) return null;
  if (originTraceparent !== null && typeof originTraceparent !== 'string') {
    return null;
  }
  if (correlation !== undefined) {
    if (!isPlainObject(correlation)) return null;
    const sessionId = correlation['sessionId'];
    const buildSha = correlation['buildSha'];
    if (
      typeof sessionId !== 'string' ||
      sessionId.length < 1 ||
      sessionId.length > 128 ||
      typeof buildSha !== 'string' ||
      buildSha.length < 1 ||
      buildSha.length > 128
    ) {
      return null;
    }
    return {
      id,
      name,
      args,
      clientId,
      seq,
      createdAt,
      originTraceparent,
      correlation: { sessionId, buildSha },
    };
  }
  return { id, name, args, clientId, seq, createdAt, originTraceparent };
}

export function parseMutationsBatchBody(
  value: unknown
): MutationsBatchBody | null {
  if (!isPlainObject(value)) return null;
  const mutations = value['mutations'];
  if (!Array.isArray(mutations)) return null;
  if (mutations.length > MAX_MUTATIONS_BATCH) return null;
  const items: MutationBatchItem[] = [];
  for (const m of mutations) {
    const item = parseMutationItem(m);
    if (item === null) return null;
    items.push(item);
  }
  return { mutations: items };
}
