import type { ServerHttp } from '@libs/sub-shared-ts/sync';

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

function abortReasonOf(signal: AbortSignal): unknown {
  if (signal.reason !== undefined) return signal.reason;
  return new DOMException('The operation was aborted.', 'AbortError');
}

function isAbortError(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  return err instanceof Error && err.name === 'AbortError';
}

async function bodyInitToBytes(init: unknown): Promise<Uint8Array | null> {
  if (init == null) return null;
  if (typeof init === 'string') return new TextEncoder().encode(init);
  if (typeof ArrayBuffer !== 'undefined' && init instanceof ArrayBuffer) {
    return new Uint8Array(init);
  }
  if (typeof Uint8Array !== 'undefined' && ArrayBuffer.isView(init)) {
    return new Uint8Array(init.buffer, init.byteOffset, init.byteLength);
  }
  if (typeof Blob !== 'undefined' && init instanceof Blob) {
    return new Uint8Array(await init.arrayBuffer());
  }
  return null;
}

async function readResponseBytes(res: Response): Promise<Uint8Array> {
  const bodyInit: unknown = '_bodyInit' in res ? res._bodyInit : undefined;
  const fromInit = await bodyInitToBytes(bodyInit);
  if (fromInit !== null) return fromInit;
  try {
    return new Uint8Array(await res.clone().arrayBuffer());
  } catch {
    try {
      return new Uint8Array(await res.arrayBuffer());
    } catch {
      return new Uint8Array(0);
    }
  }
}

async function materializeResponse(res: Response): Promise<Response> {
  const headers = new Headers(res.headers);
  headers.delete('content-length');
  if (NULL_BODY_STATUSES.has(res.status)) {
    return new Response(null, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  }
  const bytes = await readResponseBytes(res);
  return new Response(new Uint8Array(bytes), {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

function raceWithSignal<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(abortReasonOf(signal));
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(abortReasonOf(signal));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export function serveFetch(
  handler: (request: Request) => Response | Promise<Response>
): ServerHttp {
  return async (input, init) => {
    const request =
      input instanceof Request && init === undefined
        ? input
        : new Request(input, init);
    if (request.signal.aborted) {
      throw abortReasonOf(request.signal);
    }
    try {
      const response = await raceWithSignal(
        Promise.resolve(handler(request)),
        request.signal
      );
      if (request.signal.aborted) {
        throw abortReasonOf(request.signal);
      }
      return await materializeResponse(response);
    } catch (err) {
      if (isAbortError(err, request.signal)) throw err;
      const message = err instanceof Error ? err.message : String(err);
      return new Response(message, { status: 500 });
    }
  };
}
