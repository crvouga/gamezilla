import type { OpfsDirHandle, OpfsFileHandle } from './opfs';
import { isNotFoundError } from './opfs';

export async function tryGetOpfsFile(
  dir: OpfsDirHandle,
  name: string
): Promise<OpfsFileHandle | null> {
  try {
    return await dir.getFileHandle(name, { create: false });
  } catch (err) {
    if (isNotFoundError(err)) return null;
    throw err;
  }
}

export async function readOpfsBytes(
  dir: OpfsDirHandle,
  name: string
): Promise<Uint8Array | null> {
  const handle = await tryGetOpfsFile(dir, name);
  if (handle === null) return null;
  const file = await handle.getFile();
  return new Uint8Array(await file.arrayBuffer());
}

export async function writeOpfs(
  dir: OpfsDirHandle,
  name: string,
  bytes: Uint8Array
): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(bytes);
  } finally {
    await writable.close();
  }
}

export async function removeOpfsIfExists(
  dir: OpfsDirHandle,
  name: string
): Promise<void> {
  try {
    await dir.removeEntry(name);
  } catch (err) {
    if (isNotFoundError(err)) return;
    throw err;
  }
}

export type OpfsSuffixes = {
  readonly meta: string;
  readonly bin: string;
};

const MAX_OPFS_DIRECTORIES = 100_000;

type PendingOpfsDir = { readonly handle: OpfsDirHandle; readonly rel: string };

type OpfsDirScan = {
  readonly keys: string[];
  readonly subdirs: PendingOpfsDir[];
};

function joinRel(relDir: string, name: string): string {
  return relDir.length === 0 ? name : `${relDir}/${name}`;
}

async function childDirectory(
  dir: OpfsDirHandle,
  name: string
): Promise<OpfsDirHandle | null> {
  try {
    return await dir.getDirectoryHandle(name, { create: false });
  } catch {
    return null;
  }
}

async function scanDirectory(
  dir: PendingOpfsDir,
  suffixes: OpfsSuffixes
): Promise<OpfsDirScan> {
  const keys: string[] = [];
  const subdirs: PendingOpfsDir[] = [];
  for await (const name of dir.handle.keys()) {
    if (name.endsWith(suffixes.meta)) continue;
    if (name.endsWith(suffixes.bin)) {
      keys.push(joinRel(dir.rel, name.slice(0, -suffixes.bin.length)));
      continue;
    }
    const child = await childDirectory(dir.handle, name);
    if (child !== null)
      subdirs.push({ handle: child, rel: joinRel(dir.rel, name) });
  }
  return { keys, subdirs };
}

async function scanSubdirectory(
  dir: PendingOpfsDir,
  suffixes: OpfsSuffixes
): Promise<OpfsDirScan> {
  try {
    return await scanDirectory(dir, suffixes);
  } catch {
    return { keys: [], subdirs: [] };
  }
}

function absorbScan(
  keys: string[],
  pending: PendingOpfsDir[],
  scan: OpfsDirScan
): void {
  keys.push(...scan.keys);
  pending.push(...scan.subdirs.reverse());
}

export async function walkOpfsKeys(
  dir: OpfsDirHandle,
  relDir: string,
  suffixes: OpfsSuffixes
): Promise<string[]> {
  const keys: string[] = [];
  const pending: PendingOpfsDir[] = [];
  absorbScan(
    keys,
    pending,
    await scanDirectory({ handle: dir, rel: relDir }, suffixes)
  );
  for (let visited = 1; visited < MAX_OPFS_DIRECTORIES; visited++) {
    const next = pending.pop();
    if (next === undefined) return keys;
    absorbScan(keys, pending, await scanSubdirectory(next, suffixes));
  }
  if (pending.length === 0) return keys;
  throw new RangeError(`OPFS tree exceeds ${MAX_OPFS_DIRECTORIES} directories`);
}

export function bytesStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  const copy = new Uint8Array(bytes);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(copy);
      controller.close();
    },
  });
}

function contentTypeOf(parsed: unknown): string | undefined {
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  if (!('contentType' in parsed)) return undefined;
  const ct = parsed.contentType;
  return typeof ct === 'string' && ct.length > 0 ? ct : undefined;
}

export function parseMetaText(text: string): { contentType: string } {
  try {
    const ct = contentTypeOf(JSON.parse(text));
    return { contentType: ct ?? 'application/octet-stream' };
  } catch {
    return { contentType: 'application/octet-stream' };
  }
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const ab = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(ab).set(bytes);
  return ab;
}
