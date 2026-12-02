const MAX_ACKNOWLEDGEMENT_BYTES = 65_536;
// Every non-empty chunk adds at least one byte, so one read more than the byte
// limit always reaches end-of-stream for an acknowledgement within the limit.
const MAX_ACKNOWLEDGEMENT_READS = MAX_ACKNOWLEDGEMENT_BYTES + 1;
const TOO_LARGE = 'OTLP acknowledgement too large';

export async function acknowledgementBytes(
  response: Response,
  signal?: AbortSignal
): Promise<Uint8Array> {
  if (response.body === null) return new Uint8Array();
  const reader = response.body.getReader();
  const abort = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    return concatenate(await readChunks(reader));
  } catch (error) {
    await reader.cancel();
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}

async function readChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>
): Promise<Uint8Array[]> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let read = 0; read < MAX_ACKNOWLEDGEMENT_READS; read++) {
    const next = await reader.read();
    if (next.done) return chunks;
    size += next.value.byteLength;
    if (size > MAX_ACKNOWLEDGEMENT_BYTES) {
      await reader.cancel();
      throw new Error(TOO_LARGE);
    }
    chunks.push(next.value);
  }
  await reader.cancel();
  throw new Error(TOO_LARGE);
}

function concatenate(chunks: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(
    chunks.reduce((total, chunk) => total + chunk.byteLength, 0)
  );
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}
