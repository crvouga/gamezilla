// @io-wall-ok filesystem process
import { createIsolatedBrowserProcess } from '@pkgs/ui-testing-bun-webview-server-ts/wall-io';
export type ActorBrowserStorage = {
  reopenPath?: string;
  readonly browser: ReturnType<typeof createIsolatedBrowserProcess>;
  readonly dataStore: { readonly directory: string };
  readonly cleanup: () => Promise<void>;
};

export async function createActorBrowserStorage(
  id: string
): Promise<ActorBrowserStorage> {
  const { mkdtemp } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { removeTree } = await import('@pkgs/fs-server-ts/remove-tree');
  const directory = await mkdtemp(join(tmpdir(), `harness-webview-${id}-`));
  const browser = createIsolatedBrowserProcess();
  return {
    browser,
    dataStore: { directory },
    cleanup: async () => {
      await browser.close();
      removeTree(directory, { whenLocked: 'leave' });
    },
  };
}

const DEVICE_FILES = /file ?system/i;

export async function damageActorBrowserStorage(
  storage: ActorBrowserStorage
): Promise<void> {
  const { readdir, stat, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  let damaged = 0;
  const walk = async (directory: string, inside: boolean): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const within = inside || DEVICE_FILES.test(entry.name);
      if (entry.isDirectory()) {
        await walk(path, within);
      } else if (within && entry.isFile()) {
        const size = Math.max((await stat(path)).size, 4096);
        await writeFile(path, new Uint8Array(size).fill(0xa5));
        damaged += 1;
      }
    }
  };
  await walk(storage.dataStore.directory, false);
  if (damaged === 0) {
    throw new Error(
      `no stored files to damage under ${storage.dataStore.directory}`
    );
  }
}
