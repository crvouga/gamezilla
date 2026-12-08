const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

export function trackAbortableResponse(
  response: Response,
  signal: AbortSignal,
  release: () => void
): Response {
  if (response.body === null || NULL_BODY_STATUSES.has(response.status)) {
    void response.body?.cancel().catch(() => undefined);
    release();
    return response;
  }
  const reader = response.body.getReader();
  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    release();
  };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const abort = (): void => {
        if (finished) return;
        controller.error(
          signal.reason ??
            new DOMException('The request was aborted', 'AbortError')
        );
        finish();
        void reader.cancel().catch(() => undefined);
      };
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
    },
    async pull(controller) {
      try {
        const result = await reader.read();
        if (finished) return;
        if (result.done) {
          finish();
          controller.close();
        } else controller.enqueue(result.value);
      } catch (error) {
        if (finished) return;
        finish();
        controller.error(error);
      }
    },
    async cancel(reason) {
      finish();
      await reader.cancel(reason);
    },
  });
  return copyResponseHead(response, body);
}

function copyResponseHead(
  response: Response,
  body: ReadableStream<Uint8Array>
): Response {
  const tracked = new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
  for (const key of ['url', 'redirected', 'type'] as const) {
    Object.defineProperty(tracked, key, { value: response[key] });
  }
  return tracked;
}
