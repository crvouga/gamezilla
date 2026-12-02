type Chunks = { readonly chunks: readonly Uint8Array[]; readonly size: number };

/**
 * Reads the stream for at most `limit + 1` reads: every read that carries
 * bytes adds at least one byte, so a body within `limit` always ends in time.
 */
async function readChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  limit: number
): Promise<Chunks> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let read = 0; read <= limit; read++) {
    const next = await reader.read();
    if (next.done) return { chunks, size };
    size += next.value.byteLength;
    if (size > limit) throw new Error('Body too large');
    chunks.push(next.value);
  }
  throw new Error('Body too large');
}

function joinChunks({ chunks, size }: Chunks): Uint8Array {
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export async function readBoundedBody(
  request: Request,
  limit: number
): Promise<Uint8Array> {
  if (!request.body) throw new Error('Missing body');
  const reader = request.body.getReader();
  try {
    return joinChunks(await readChunks(reader, limit));
  } finally {
    await reader.cancel();
  }
}
