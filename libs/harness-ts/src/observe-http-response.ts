import { HttpAbortError } from '@pkgs/http-client-shared-ts/http-abort-error';

export function observeHttpResponse(
  work: Promise<Response>,
  signal: AbortSignal
): Promise<Response> {
  return new Promise((resolve, reject) => {
    let cancelled = false;
    const detach = new AbortController();
    const onAbort = () => {
      cancelled = true;
      detach.abort();
      reject(new HttpAbortError());
    };
    if (signal.aborted) onAbort();
    else
      signal.addEventListener('abort', onAbort, {
        once: true,
        signal: detach.signal,
      });
    work.then(
      async (response) => {
        detach.abort();
        if (cancelled) {
          await response.body?.cancel().catch(() => undefined);
          return;
        }
        resolve(response);
      },
      (error: unknown) => {
        detach.abort();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    );
  });
}
