import type { BlobTransport } from '@pkgs/sync-engine-results-shared-ts/blob-wire';

export class UploadHalted extends Error {
  constructor() {
    super('The upload was halted.');
    this.name = 'UploadHalted';
  }
}

function untilHalted<T>(work: Promise<T>, halt: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stop = (): void => reject(new UploadHalted());
    if (halt.aborted) {
      stop();
      return;
    }
    halt.addEventListener('abort', stop, { once: true });
    work
      .then(resolve, reject)
      .finally(() => halt.removeEventListener('abort', stop));
  });
}

export function haltingBlobTransport(
  transport: BlobTransport,
  halt: AbortSignal
): BlobTransport {
  return {
    putChunk: (chunk) => untilHalted(transport.putChunk(chunk), halt),
    status: (id) => untilHalted(transport.status(id), halt),
    complete: (id) => untilHalted(transport.complete(id), halt),
  };
}
