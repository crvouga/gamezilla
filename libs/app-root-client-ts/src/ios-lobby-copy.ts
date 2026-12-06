import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';

export const IOS_NEW_SPACE_LABEL = 'New space';

const SNAPSHOT_KEY_PREFIX = 'sqlite-snapshot:';

export function iosSnapshotStorageKey(key: string): boolean {
  return key.startsWith(SNAPSHOT_KEY_PREFIX);
}

export type IosLobbyLabels = {
  readonly empty: string | null;
  readonly hosting: string | null;
};

export type IosLobbyCounts = {
  readonly hosted: number;
  readonly live: number;
};

export function iosLobbyCountsKey(): string {
  return technicalKey('lobby-counts', ':');
}

export function countValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value !== 'string') return 0;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function iosLobbyLabels(
  hosted: number,
  liveSpaces: number
): IosLobbyLabels {
  const safeHosted = hosted > 0 ? Math.floor(hosted) : 0;
  if (safeHosted <= 0 && liveSpaces <= 0) {
    return { empty: 'No spaces yet', hosting: null };
  }
  if (safeHosted === 1) return { empty: null, hosting: 'Hosting 1 space' };
  if (safeHosted > 1) {
    return {
      empty: null,
      hosting: `Hosting ${String(safeHosted)} spaces`,
    };
  }
  return { empty: null, hosting: null };
}

function finiteCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return value;
}

function parsedJson(cache: string): unknown {
  try {
    return JSON.parse(cache);
  } catch {
    return null;
  }
}

function countsFromCache(cache: string | null): IosLobbyCounts | null {
  if (cache === null) return null;
  const parsed = parsedJson(cache);
  if (typeof parsed !== 'object' || parsed === null) return null;
  if (!('hosted' in parsed) || !('live' in parsed)) return null;
  const hosted = finiteCount(parsed.hosted);
  const live = finiteCount(parsed.live);
  if (hosted === null || live === null) return null;
  return { hosted, live };
}

export function iosLobbyCachedCounts(
  cache: string | null
): IosLobbyCounts | null {
  return countsFromCache(cache);
}

export function iosLobbyFirstCounts(
  keys: readonly string[],
  cache: string | null
): IosLobbyCounts | null {
  const cached = countsFromCache(cache);
  if (cached !== null) return cached;
  for (const key of keys) {
    if (key.startsWith(SNAPSHOT_KEY_PREFIX)) return null;
  }
  return { hosted: 0, live: 0 };
}
