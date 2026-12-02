import type { MutationUploadRow } from './mutation-upload-queue';
import { isRecord } from './query-wire-validation';

function validAckSeq(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isKnownVerdict(verdict: unknown, pending: Set<string>): boolean {
  if (!isRecord(verdict)) return false;
  const mutationId: unknown = verdict['mutationId'];
  if (typeof mutationId !== 'string' || !pending.delete(mutationId))
    return false;
  return (
    verdict['status'] === 'applied' ||
    (verdict['status'] === 'rejected' &&
      typeof verdict['code'] === 'string' &&
      typeof verdict['message'] === 'string')
  );
}

function verdictsMatch(
  verdicts: readonly unknown[],
  mutations: readonly MutationUploadRow[]
): boolean {
  const pending = new Set(mutations.map((row) => row.id));
  return verdicts.every((verdict) => isKnownVerdict(verdict, pending));
}

export function validMutationResponse(
  value: unknown,
  mutations: readonly MutationUploadRow[]
): boolean {
  if (!isRecord(value)) return false;
  const verdicts: unknown = value['verdicts'];
  if (
    value['ok'] !== true ||
    !Number.isFinite(value['serverTimeMs']) ||
    !validAckSeq(value['ackSeq']) ||
    !Array.isArray(verdicts) ||
    verdicts.length !== mutations.length
  )
    return false;
  return verdictsMatch(verdicts, mutations);
}
