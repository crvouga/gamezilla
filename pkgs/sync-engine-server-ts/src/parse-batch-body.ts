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

function isQueryVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

type QueryOptionalFields = Pick<
  QueryBatchItem,
  'lastHash' | 'checkpoint' | 'version' | 'period'
>;

function queryOptionalFields(
  value: Record<string, unknown>
): QueryOptionalFields | null {
  const lastHash = optionalString(value['lastHash']);
  const checkpoint = optionalString(value['checkpoint']);
  const period = optionalString(value['period']);
  const version = value['version'];
  if (!lastHash.ok || !checkpoint.ok || !period.ok) return null;
  if (version !== undefined && !isQueryVersion(version)) return null;
  return {
    ...(lastHash.value === undefined ? {} : { lastHash: lastHash.value }),
    ...(checkpoint.value === undefined ? {} : { checkpoint: checkpoint.value }),
    ...(version === undefined ? {} : { version }),
    ...(period.value === undefined ? {} : { period: period.value }),
  };
}

function parseQueryItem(value: unknown): QueryBatchItem | null {
  if (!isPlainObject(value)) return null;
  const name = value['name'];
  if (typeof name !== 'string' || name.length < 1) return null;
  const optionals = queryOptionalFields(value);
  if (optionals === null) return null;
  return {
    name,
    ...(value['supportsRetryableErrors'] === true
      ? { supportsRetryableErrors: true }
      : {}),
    params: value['params'] === undefined ? {} : value['params'],
    ...optionals,
  };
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

type MutationCore = Omit<MutationBatchItem, 'correlation'>;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1;
}

function isCorrelationToken(value: unknown): value is string {
  return isNonEmptyString(value) && value.length <= 128;
}

function isTraceparent(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function parseMutationIdentity(
  value: Record<string, unknown>
): Pick<MutationCore, 'id' | 'name' | 'args' | 'clientId'> | null {
  const id = value['id'];
  const name = value['name'];
  const args = value['args'];
  const clientId = value['clientId'];
  if (!isNonEmptyString(id) || !isNonEmptyString(name)) return null;
  if (typeof args !== 'string' || !isNonEmptyString(clientId)) return null;
  return { id, name, args, clientId };
}

function parseMutationTiming(
  value: Record<string, unknown>
): Pick<MutationCore, 'seq' | 'createdAt' | 'originTraceparent'> | null {
  const seq = value['seq'];
  const createdAt = value['createdAt'];
  const originTraceparent = value['originTraceparent'];
  if (typeof seq !== 'number' || !Number.isInteger(seq) || seq < 0) return null;
  if (!isNonEmptyString(createdAt) || !isTraceparent(originTraceparent)) {
    return null;
  }
  return { seq, createdAt, originTraceparent };
}

function parseCorrelation(
  value: unknown
): NonNullable<MutationBatchItem['correlation']> | null {
  if (!isPlainObject(value)) return null;
  const sessionId = value['sessionId'];
  const buildSha = value['buildSha'];
  if (!isCorrelationToken(sessionId) || !isCorrelationToken(buildSha)) {
    return null;
  }
  return { sessionId, buildSha };
}

function parseMutationItem(value: unknown): MutationBatchItem | null {
  if (!isPlainObject(value)) return null;
  const identity = parseMutationIdentity(value);
  const timing = parseMutationTiming(value);
  if (identity === null || timing === null) return null;
  const core: MutationCore = { ...identity, ...timing };
  const correlation = value['correlation'];
  if (correlation === undefined) return core;
  const parsedCorrelation = parseCorrelation(correlation);
  if (parsedCorrelation === null) return null;
  return { ...core, correlation: parsedCorrelation };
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
