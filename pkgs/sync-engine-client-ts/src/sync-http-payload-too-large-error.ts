export class SyncHttpPayloadTooLargeError extends Error {
  override readonly name = 'SyncHttpPayloadTooLargeError';
  readonly maxBytes: number | null;

  constructor(maxBytes: number | null) {
    super(`payload_too_large:${maxBytes ?? 'unknown'}`);
    this.maxBytes = maxBytes;
  }
}
