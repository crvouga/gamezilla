import { ObjectStoreWithPrefix } from '@pkgs/object-store-root-shared-ts/impl-with-prefix';
import type {
  ObjectStore,
  StoredObject,
} from '@pkgs/object-store-root-shared-ts/interface';
import type { S3ObjectStoreConfig } from '@pkgs/object-store-s3-shared-ts/s3-config';

class LazyObjectStore implements ObjectStore {
  private pending: Promise<ObjectStore> | undefined;

  constructor(private readonly load: () => Promise<ObjectStore>) {}

  private store(): Promise<ObjectStore> {
    this.pending ??= this.load().catch((error: unknown) => {
      this.pending = undefined;
      throw error;
    });
    return this.pending;
  }

  async get(key: string): Promise<StoredObject | null> {
    return (await this.store()).get(key);
  }
  async put(key: string, bytes: Uint8Array, contentType: string) {
    return (await this.store()).put(key, bytes, contentType);
  }
  async head(key: string) {
    return (await this.store()).head(key);
  }
  async delete(key: string) {
    return (await this.store()).delete(key);
  }
  async deleteMany(keys: readonly string[]) {
    return (await this.store()).deleteMany(keys);
  }
  async getUri(key: string) {
    return (await this.store()).getUri(key);
  }
  async listKeys(prefix?: string) {
    return (await this.store()).listKeys(prefix);
  }
  withPrefix(prefix: string): ObjectStore {
    return new ObjectStoreWithPrefix(this, prefix);
  }
}

export function lazyObjectStore(load: () => Promise<ObjectStore>): ObjectStore {
  return new LazyObjectStore(load);
}

export function lazyS3ObjectStore(config: S3ObjectStoreConfig): ObjectStore {
  return lazyObjectStore(async () => {
    const { createS3ObjectStore } = await import(
      '@pkgs/object-store-s3-server-ts/impl-s3'
    );
    return createS3ObjectStore(config);
  });
}
