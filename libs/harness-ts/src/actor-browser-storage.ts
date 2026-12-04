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
const MAX_DAMAGE_DIRECTORIES = 10_000;

type PendingDirectory = {
  readonly directory: string;
  readonly inside: boolean;
};

export async function damageActorBrowserStorage(
  storage: ActorBrowserStorage
): Promise<void> {
  const { readdir, stat, writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  let damaged = 0;
  const pending: PendingDirectory[] = [
    { directory: storage.dataStore.directory, inside: false },
  ];
  for (let visited = 0; visited < MAX_DAMAGE_DIRECTORIES; visited++) {
    const next = pending.pop();
    if (next === undefined) break;
    for (const entry of await readdir(next.directory, {
      withFileTypes: true,
    })) {
      const path = join(next.directory, entry.name);
      const within = next.inside || DEVICE_FILES.test(entry.name);
      if (entry.isDirectory()) {
        pending.push({ directory: path, inside: within });
      } else if (within && entry.isFile()) {
        const size = Math.max((await stat(path)).size, 4096);
        await writeFile(path, new Uint8Array(size).fill(0xa5));
        damaged += 1;
      }
    }
  }
  if (pending.length > 0) {
    throw new Error(
      `stored files under ${storage.dataStore.directory} nest deeper than ${MAX_DAMAGE_DIRECTORIES} directories`
    );
  }
  if (damaged === 0) {
    throw new Error(
      `no stored files to damage under ${storage.dataStore.directory}`
    );
  }
}
