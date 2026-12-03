const READ_RANGE_BYTES = 1024 * 1024;

export type BlobSource = Uint8Array | Blob | ReadableStream<Uint8Array>;

function bytesStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  let sent = false;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (!sent) controller.enqueue(bytes);
      sent = true;
      controller.close();
    },
  });
}

function blobStream(blob: Blob): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (offset >= blob.size) {
          controller.close();
          return;
        }
        const end = Math.min(offset + READ_RANGE_BYTES, blob.size);
        const range = await blob.slice(offset, end).arrayBuffer();
        offset = end;
        controller.enqueue(new Uint8Array(range));
      },
    },
    { highWaterMark: 0 }
  );
}

export function sourceStream(source: BlobSource): ReadableStream<Uint8Array> {
  if (source instanceof Uint8Array) return bytesStream(source);
  if (source instanceof Blob) return blobStream(source);
  return source;
}
