import type {
  MutationUploadResult,
  MutationUploadRow,
} from './mutation-upload-queue';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAcceptedVerdict(verdict: unknown, pending: Set<string>): boolean {
  if (!isRecord(verdict)) return false;
  const { mutationId, status, code, message } = verdict;
  if (typeof mutationId !== 'string' || !pending.delete(mutationId))
    return false;
  return (
    status === 'applied' ||
    (status === 'rejected' &&
      typeof code === 'string' &&
      typeof message === 'string')
  );
}

export function validMutationResponse(
  value: unknown,
  mutations: readonly MutationUploadRow[]
): value is MutationUploadResult {
  if (!isRecord(value)) return false;
  const { ok, serverTimeMs, ackSeq, verdicts } = value;
  if (
    ok !== true ||
    !Number.isFinite(serverTimeMs) ||
    typeof ackSeq !== 'number' ||
    !Number.isSafeInteger(ackSeq) ||
    ackSeq < 0 ||
    !Array.isArray(verdicts) ||
    verdicts.length !== mutations.length
  )
    return false;
  const pending = new Set(mutations.map((row) => row.id));
  const list: readonly unknown[] = verdicts;
  return list.every((verdict) => isAcceptedVerdict(verdict, pending));
}
