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

type Optional<T> =
  | { readonly ok: true; readonly value: T | undefined }
  | { readonly ok: false };

type QueryOptionals = {
  readonly lastHash?: string;
  readonly checkpoint?: string;
  readonly version?: number;
  readonly period?: string;
};

type Correlation = {
  readonly sessionId: string;
  readonly buildSha: string;
};

type MutationBase = Omit<MutationBatchItem, 'correlation'>;

const CORRELATION_MAX_LENGTH = 128;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 1;
}

function isCorrelationToken(value: unknown): value is string {
  return isNonEmptyString(value) && value.length <= CORRELATION_MAX_LENGTH;
}

function isSequence(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isTraceparent(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function optionalString(value: unknown): Optional<string> {
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value === 'string') return { ok: true, value };
  return { ok: false };
}

function optionalVersion(value: unknown): Optional<number> {
  if (value === undefined) return { ok: true, value: undefined };
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
    return { ok: true, value };
  }
  return { ok: false };
}

function parseQueryOptionals(
  value: Record<string, unknown>
): QueryOptionals | null {
  const lastHash = optionalString(value['lastHash']);
  const checkpoint = optionalString(value['checkpoint']);
  const version = optionalVersion(value['version']);
  const period = optionalString(value['period']);
  if (!lastHash.ok || !checkpoint.ok || !version.ok || !period.ok) return null;
  return {
    ...(lastHash.value === undefined ? {} : { lastHash: lastHash.value }),
    ...(checkpoint.value === undefined ? {} : { checkpoint: checkpoint.value }),
    ...(version.value === undefined ? {} : { version: version.value }),
    ...(period.value === undefined ? {} : { period: period.value }),
  };
}

function parseQueryItem(value: unknown): QueryBatchItem | null {
  if (!isPlainObject(value)) return null;
  const name = value['name'];
  if (!isNonEmptyString(name)) return null;
  const optionals = parseQueryOptionals(value);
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

function parseCorrelation(value: unknown): Correlation | null {
  if (!isPlainObject(value)) return null;
  const sessionId = value['sessionId'];
  const buildSha = value['buildSha'];
  if (!isCorrelationToken(sessionId) || !isCorrelationToken(buildSha)) {
    return null;
  }
  return { sessionId, buildSha };
}

function optionalCorrelation(value: unknown): Optional<Correlation> {
  if (value === undefined) return { ok: true, value: undefined };
  const correlation = parseCorrelation(value);
  return correlation === null
    ? { ok: false }
    : { ok: true, value: correlation };
}

function parseMutationBase(
  value: Record<string, unknown>
): MutationBase | null {
  const id = value['id'];
  const name = value['name'];
  const args = value['args'];
  const clientId = value['clientId'];
  const seq = value['seq'];
  const createdAt = value['createdAt'];
  const originTraceparent = value['originTraceparent'];
  if (
    !isNonEmptyString(id) ||
    !isNonEmptyString(name) ||
    typeof args !== 'string' ||
    !isNonEmptyString(clientId) ||
    !isSequence(seq) ||
    !isNonEmptyString(createdAt) ||
    !isTraceparent(originTraceparent)
  ) {
    return null;
  }
  return { id, name, args, clientId, seq, createdAt, originTraceparent };
}

function parseMutationItem(value: unknown): MutationBatchItem | null {
  if (!isPlainObject(value)) return null;
  const base = parseMutationBase(value);
  const correlation = optionalCorrelation(value['correlation']);
  if (base === null || !correlation.ok) return null;
  return {
    ...base,
    ...(correlation.value === undefined
      ? {}
      : { correlation: correlation.value }),
  };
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
