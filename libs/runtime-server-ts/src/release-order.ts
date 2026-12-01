import type { KvImplPostgres } from '@pkgs/kv-postgres-shared-ts/impl-postgres';

export type ClaimOutcome = 'claimed' | 'superseded';

export type SequenceStore = Pick<KvImplPostgres, 'get' | 'put'>;

type KvKey = Parameters<KvImplPostgres['get']>[0];

const SEQUENCE_KEY = 'release/data-sequence' as unknown as KvKey;
const SEQUENCE_FIELD = 'release/sequence' as unknown as KvKey;

export function parseSequence(raw: string | undefined): number {
  const value = Number(raw?.trim());
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(
      `release sequence must be a positive integer, got '${raw ?? ''}'`
    );
  }
  return value;
}

export async function recordedSequence(store: SequenceStore): Promise<number> {
  const stored = (await store.get(SEQUENCE_KEY))?.[SEQUENCE_FIELD];
  return typeof stored === 'number' && Number.isSafeInteger(stored)
    ? stored
    : 0;
}

export async function claimDataRelease(
  store: SequenceStore,
  sequence: number
): Promise<ClaimOutcome> {
  if ((await recordedSequence(store)) > sequence) return 'superseded';
  await store.put(SEQUENCE_KEY, { [SEQUENCE_FIELD]: sequence });
  return 'claimed';
}
