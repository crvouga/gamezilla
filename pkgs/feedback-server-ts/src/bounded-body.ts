function contentLength(request: Request): number | null {
  const raw = request.headers.get('Content-Length');
  if (raw === null || raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function boundedBodyStream(
  request: Request,
  limit: number
): ReadableStream<Uint8Array> {
  if (!request.body) throw new Error('Missing body');
  const declared = contentLength(request);
  if (declared !== null && declared > limit) throw new Error('Body too large');
  const reader = request.body.getReader();
  let size = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await reader.read();
      if (next.done) {
        controller.close();
        return;
      }
      size += next.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        controller.error(new Error('Body too large'));
        return;
      }
      controller.enqueue(next.value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}
