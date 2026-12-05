// @io-wall-ok process
import { dirname, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type {
  NodeFs,
  NodeFsDirent,
} from '@pkgs/object-store-node-fs-shared-ts/node-fs';
import { ObjectStoreWithPrefix } from '@pkgs/object-store-root-shared-ts/impl-with-prefix';
import type {
  ObjectStore,
  StoredObject,
} from '@pkgs/object-store-root-shared-ts/interface';
import { assertLogicalObjectKey } from '@pkgs/object-store-root-shared-ts/namespace-guard';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

const META_SUFFIX = '.meta.json';
const DEFAULT_CONTENT_TYPE = 'application/octet-stream';
const MAX_WALK_DIRS = 1_000_000;

function isEnoent(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}

const BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_ATTEMPTS = 200;

function isBusy(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    BUSY_CODES.has(String(error.code))
  );
}

function createSequence(): () => number {
  let last = 0;
  return () => {
    last += 1;
    return last;
  };
}

const nextTmpSeq = createSequence();

function nextTmpPath(dest: string): string {
  return `${dest}.${String(process.pid)}.${String(nextTmpSeq())}.tmp`;
}

export type ObjectStoreFsLayout = 'sidecar' | 'tree';

export type NodeFsObjectStoreOptions = {
  readonly rootDir: string;
  readonly fs: NodeFs;
  readonly layout?: ObjectStoreFsLayout;
  readonly skipDirNames?: ReadonlySet<string>;
};

type Meta = {
  readonly contentType: string;
};

function isMeta(value: unknown): value is Meta {
  return (
    typeof value === 'object' &&
    value !== null &&
    'contentType' in value &&
    typeof value.contentType === 'string'
  );
}

function parseMeta(raw: string): Meta {
  const parsed: unknown = JSON.parse(raw);
  if (!isMeta(parsed)) {
    throw new Error(
      'ObjectStoreImplNodeFs: sidecar metadata has no contentType'
    );
  }
  return parsed;
}

const CONTENT_TYPE_BY_SUFFIX: readonly (readonly [string, string])[] = [
  ['.webp', 'image/webp'],
  ['.svg', 'image/svg+xml'],
  ['.json', 'application/json'],
  ['.ts', 'text/typescript'],
  ['.tsx', 'text/typescript'],
  ['.js', 'text/javascript'],
  ['.cjs', 'text/javascript'],
  ['.mjs', 'text/javascript'],
  ['.md', 'text/markdown'],
  ['.html', 'text/html'],
  ['.css', 'text/css'],
  ['.sql', 'application/sql'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.ndjson', 'text/plain; charset=utf-8'],
];

function bytesStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  const copy = new Uint8Array(bytes);
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(copy);
      controller.close();
    },
  });
}

function guessContentType(key: string): string {
  const lower = key.toLowerCase();
  const match = CONTENT_TYPE_BY_SUFFIX.find(([suffix]) =>
    lower.endsWith(suffix)
  );
  return match?.[1] ?? DEFAULT_CONTENT_TYPE;
}

export class ObjectStoreImplNodeFs implements ObjectStore {
  private readonly rootDir: string;
  private readonly fs: NodeFs;
  private readonly layout: ObjectStoreFsLayout;
  private readonly skipDirNames: ReadonlySet<string>;

  constructor(options: NodeFsObjectStoreOptions) {
    if (options.rootDir.trim().length === 0) {
      throw new Error('ObjectStoreImplNodeFs: rootDir must be non-empty');
    }
    this.rootDir = resolve(options.rootDir);
    this.fs = options.fs;
    this.layout = options.layout ?? 'sidecar';
    this.skipDirNames = options.skipDirNames ?? new Set();
  }

  private resolveDataPath(key: string): string {
    assertLogicalObjectKey(key);
    const dataPath = resolve(this.rootDir, ...key.split('/'));
    const rel = slashPath(relative(this.rootDir, dataPath));
    if (rel.startsWith('..') || rel.includes('../')) {
      throw new Error(`ObjectStoreImplNodeFs: key escapes rootDir: ${key}`);
    }
    return dataPath;
  }

  private async writeFileAtomic(
    dest: string,
    contents: Uint8Array | string
  ): Promise<void> {
    const dir = dirname(dest);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.fs.mkdir(dir, { recursive: true });
        await this.writeNewFile(dest, contents);
        return;
      } catch (error) {
        if (!isEnoent(error) || attempt === 2) throw error;
      }
    }
  }

  private async writeNewFile(
    dest: string,
    contents: Uint8Array | string
  ): Promise<void> {
    const tmp = nextTmpPath(dest);
    try {
      await this.fs.writeFile(tmp, contents);
      await this.replace(tmp, dest);
    } finally {
      await this.fs.rm(tmp, { force: true });
    }
  }

  private async replace(tmp: string, dest: string): Promise<void> {
    for (let attempt = 1; attempt <= RENAME_ATTEMPTS; attempt++) {
      try {
        await this.fs.rename(tmp, dest);
        return;
      } catch (error) {
        if (isBusy(error) && attempt < RENAME_ATTEMPTS) continue;
        if (attempt > 1) throw error;
        await this.fs.rm(dest, { force: true });
      }
    }
  }

  async get(key: string): Promise<StoredObject | null> {
    const dataPath = this.resolveDataPath(key);
    if (this.layout === 'tree') {
      try {
        const bytes = new Uint8Array(await this.fs.readFile(dataPath));
        return {
          body: bytesStream(bytes),
          contentType: guessContentType(key),
          size: bytes.byteLength,
        };
      } catch {
        return null;
      }
    }
    const metaPath = `${dataPath}${META_SUFFIX}`;
    try {
      const [raw, metaRaw] = await Promise.all([
        this.fs.readFile(dataPath),
        this.fs.readFile(metaPath, 'utf8'),
      ]);
      const meta = parseMeta(metaRaw);
      const bytes = new Uint8Array(raw);
      return {
        body: bytesStream(bytes),
        contentType: meta.contentType,
        size: bytes.byteLength,
      };
    } catch {
      return null;
    }
  }

  async put(
    key: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<void> {
    const dataPath = this.resolveDataPath(key);
    await this.writeFileAtomic(dataPath, bytes);
    if (this.layout === 'sidecar') {
      const meta: Meta = { contentType };
      await this.writeFileAtomic(
        `${dataPath}${META_SUFFIX}`,
        JSON.stringify(meta)
      );
    }
  }

  async head(key: string): Promise<boolean> {
    const dataPath = this.resolveDataPath(key);
    try {
      await this.fs.stat(dataPath);
      return true;
    } catch {
      return false;
    }
  }

  async delete(key: string): Promise<void> {
    const dataPath = this.resolveDataPath(key);
    await this.fs.rm(dataPath, { force: true });
    if (this.layout === 'sidecar') {
      await this.fs.rm(`${dataPath}${META_SUFFIX}`, { force: true });
    }
  }

  async deleteMany(keys: readonly string[]): Promise<void> {
    for (const key of keys) await this.delete(key);
  }

  async getUri(key: string): Promise<string | null> {
    if (!(await this.head(key))) return null;
    return pathToFileURL(this.resolveDataPath(key)).href;
  }

  async listKeys(prefix = ''): Promise<readonly string[]> {
    const keys: string[] = [];
    await this.walk(keys);
    const filtered =
      prefix.length === 0 ? keys : keys.filter((k) => k.startsWith(prefix));
    return filtered.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  private async walk(out: string[]): Promise<void> {
    const pending: string[] = [''];
    for (let visited = 0; visited < MAX_WALK_DIRS; visited++) {
      const relDir = pending.pop();
      if (relDir === undefined) return;
      await this.visitDir(relDir, out, pending);
    }
    if (pending.length > 0) {
      throw new RangeError(
        `ObjectStoreImplNodeFs: walk exceeds ${String(MAX_WALK_DIRS)} directories`
      );
    }
  }

  private async visitDir(
    relDir: string,
    out: string[],
    pending: string[]
  ): Promise<void> {
    const abs =
      relDir.length === 0 ? this.rootDir : resolve(this.rootDir, relDir);
    let entries: readonly NodeFsDirent[];
    try {
      entries = await this.fs.readdir(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const name = entry.name;
      if (this.skipDirNames.has(name)) continue;
      const childRel = relDir.length === 0 ? name : `${relDir}/${name}`;
      if (entry.isDirectory()) {
        pending.push(childRel);
        continue;
      }
      if (!entry.isFile()) continue;
      if (this.layout === 'sidecar' && name.endsWith(META_SUFFIX)) continue;
      out.push(childRel);
    }
  }

  withPrefix(prefix: string): ObjectStore {
    return new ObjectStoreWithPrefix(this, prefix);
  }
}

export function createNodeFsObjectStore(
  options: NodeFsObjectStoreOptions
): ObjectStore {
  return new ObjectStoreImplNodeFs(options);
}
