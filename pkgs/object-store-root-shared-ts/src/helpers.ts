import type { ObjectStore } from './interface';

export async function readBytes(
  stream: ReadableStream<Uint8Array>
): Promise<Uint8Array> {
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readUtf8(
  store: ObjectStore,
  key: string
): Promise<string | null> {
  const obj = await store.get(key);
  if (obj === null) return null;
  const bytes = await readBytes(obj.body);
  return new TextDecoder().decode(bytes);
}

export async function writeUtf8(
  store: ObjectStore,
  key: string,
  text: string,
  contentType = 'text/plain; charset=utf-8'
): Promise<void> {
  await store.put(key, new TextEncoder().encode(text), contentType);
}

export async function readObjectBytes(
  store: ObjectStore,
  key: string
): Promise<Uint8Array | null> {
  const obj = await store.get(key);
  if (obj === null) return null;
  return readBytes(obj.body);
}
