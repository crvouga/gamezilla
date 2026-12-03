import type { MutationFailure } from './mutations-types';
import { MutationError } from './mutations-types';

export function mutationErrorToFailure(
  e: MutationError,
  mutationName: string
): MutationFailure {
  return {
    rule: mutationName,
    code: e.code,
    message: e.message,
    ...(e.meta !== undefined ? { meta: e.meta } : {}),
  };
}

export function isMutationError(e: unknown): e is MutationError {
  return e instanceof MutationError;
}

export const BLOB_REFUSAL_MESSAGES = {
  blob_missing: 'The file was not found. Choose it again.',
  blob_empty: 'The file is empty.',
  blob_too_large: 'The file is larger than this action accepts.',
  blob_type: 'This kind of file is not accepted here.',
  blob_quota: 'Too many files are waiting to be sent. Try again later.',
  blob_conflict: 'The file does not match what was already sent.',
  blob_corrupt: 'The file was damaged while it was sent. Choose it again.',
  blob_incomplete: 'The file did not finish sending. Try again.',
} as const;

export type BlobRefusalCode = keyof typeof BLOB_REFUSAL_MESSAGES;

export function isBlobRefusalCode(value: unknown): value is BlobRefusalCode {
  return (
    typeof value === 'string' && Object.hasOwn(BLOB_REFUSAL_MESSAGES, value)
  );
}

export function blobRefusal(code: BlobRefusalCode): {
  readonly code: BlobRefusalCode;
  readonly message: string;
} {
  return { code, message: BLOB_REFUSAL_MESSAGES[code] };
}

export class BlobRefusedError extends Error {
  readonly code: BlobRefusalCode;

  constructor(code: BlobRefusalCode) {
    super(BLOB_REFUSAL_MESSAGES[code]);
    this.name = 'BlobRefusedError';
    this.code = code;
  }
}
