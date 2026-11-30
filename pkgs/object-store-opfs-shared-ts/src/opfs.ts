export type OpfsWritable = {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
};

export type OpfsFileHandle = {
  createWritable(): Promise<OpfsWritable>;
  getFile(): Promise<{
    arrayBuffer(): Promise<ArrayBuffer>;
    type: string;
    size: number;
  }>;
};

export type OpfsDirHandle = {
  getFileHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<OpfsFileHandle>;
  getDirectoryHandle(
    name: string,
    options?: { create?: boolean }
  ): Promise<OpfsDirHandle>;
  removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
  keys(): AsyncIterableIterator<string>;
};

export type OpfsRootProvider = () => Promise<OpfsDirHandle>;

export function isNotFoundError(err: unknown): boolean {
  return err instanceof Error && err.name === 'NotFoundError';
}

export function notFoundError(name: string): Error {
  const err = new Error(`NotFoundError: ${name}`);
  err.name = 'NotFoundError';
  return err;
}
