// @io-wall-ok filesystem
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { retainedAssetKey } from '../src/retained-assets';

const UPLOAD_CONCURRENCY = 16;

export async function retainReleaseAssets(
  dist: string,
  store: Pick<ObjectStore, 'head' | 'put'>
): Promise<void> {
  const directory = join(dist, 'assets');
  const files = await readdir(directory, { withFileTypes: true });
  const names = files.map((file) => {
    const key = retainedAssetKey(`/assets/${file.name}`);
    if (!file.isFile() || key === null)
      throw new Error(`Release asset is not a versioned file: ${file.name}`);
    return key;
  });
  const batches = Math.ceil(names.length / UPLOAD_CONCURRENCY);
  for (let batch = 0; batch < batches; batch++) {
    const offset = batch * UPLOAD_CONCURRENCY;
    const results = await Promise.allSettled(
      names.slice(offset, offset + UPLOAD_CONCURRENCY).map(async (key) => {
        if (await store.head(key)) return;
        const file = Bun.file(join(directory, key));
        await store.put(
          key,
          new Uint8Array(await file.arrayBuffer()),
          file.type
        );
      })
    );
    for (const result of results)
      if (result.status === 'rejected') throw result.reason;
  }
}
