import type {
  MutationBatchResponse,
  MutationVerdict,
} from '@pkgs/sync-engine-shared-ts/v2';
import { isRecord } from './query-wire-validation';

function isVerdict(value: unknown): value is MutationVerdict {
  if (!isRecord(value) || typeof value['mutationId'] !== 'string') return false;
  if (value['status'] === 'applied') return true;
  return (
    value['status'] === 'rejected' &&
    typeof value['code'] === 'string' &&
    typeof value['message'] === 'string' &&
    (value['meta'] === undefined || isRecord(value['meta']))
  );
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return (
    isRecord(value) &&
    Object.values(value).every((item) => typeof item === 'string')
  );
}

export function isMutationUploadResult(
  value: unknown
): value is MutationBatchResponse {
  if (!isRecord(value)) return false;
  const verdicts: unknown = value['verdicts'];
  return (
    value['ok'] === true &&
    typeof value['serverTimeMs'] === 'number' &&
    typeof value['ackSeq'] === 'number' &&
    Array.isArray(verdicts) &&
    verdicts.every(isVerdict) &&
    (value['topicPushSeqs'] === undefined ||
      isStringRecord(value['topicPushSeqs']))
  );
}
