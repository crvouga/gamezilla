export interface StoredObject {
  readonly body: ReadableStream<Uint8Array>;
  readonly contentType: string;
  readonly size: number;
}

export interface ObjectStore {
  get(key: string): Promise<StoredObject | null>;

  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>;

  head(key: string): Promise<boolean>;

  delete(key: string): Promise<void>;

  deleteMany(keys: readonly string[]): Promise<void>;

  getUri(key: string): Promise<string | null>;

  listKeys(prefix?: string): Promise<readonly string[]>;

  withPrefix(prefix: string): ObjectStore;
}
