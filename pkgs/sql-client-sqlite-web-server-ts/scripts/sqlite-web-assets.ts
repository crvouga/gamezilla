// @io-wall-ok filesystem
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  DEFAULT_WORKSPACE_SCOPES,
  workspaceExportsResolver,
} from '@pkgs/vite-workspace-resolver-server-ts/vite-workspace-resolver';
import { build, type Plugin, type UserConfig } from 'vite';

const WORKER_BUNDLES = [
  { entry: 'db-host-shared-worker.ts', out: 'db-host-shared-worker.js' },
  { entry: 'sqlite-worker-entry.ts', out: 'sqlite-worker.js' },
  { entry: 'sql-host-entry.ts', out: 'sql-host.js' },
] as const;

const WORKER_COPIES = [
  { from: 'sql-host.html', out: 'sql-host.html' },
] as const;

const UNUSED_LIBRARY_WORKER_DIR = 'assets';

const STALE_WORKER_FILES = [
  UNUSED_LIBRARY_WORKER_DIR,
  'sqlite-worker-entry.js',
  'worker',
  'worker.js',
  'wa-sqlite.wasm',
];

export type SqlWorkersOptions = {
  repoRoot: string;
  outDir: string;
  force?: boolean;
};

export type SqliteWasmOptions = {
  repoRoot: string;
  outDir: string;
};

const CLIENT_PACKAGE = '@pkgs/sql-client-sqlite-web-client-ts';
const PKG_DIR = CLIENT_PACKAGE.slice(1);

function pkgSrc(repoRoot: string): string {
  return join(repoRoot, PKG_DIR, 'src');
}

function requirePkg(repoRoot: string): NodeJS.Require {
  return createRequire(join(repoRoot, PKG_DIR, 'package.json'));
}

function mtimeOrZero(path: string): number {
  return existsSync(path) ? statSync(path).mtimeMs : 0;
}

const MAX_SOURCE_TREE_ENTRIES = 100_000;

type SourceTreeEntry = { readonly path: string; readonly isDirectory: boolean };

function isSourceFile(path: string): boolean {
  return path.endsWith('.ts') || path.endsWith('.html');
}

function readSourceTreeLevel(dir: string): readonly SourceTreeEntry[] {
  return readdirSync(dir, { withFileTypes: true }).map((entry) => ({
    path: join(dir, entry.name),
    isDirectory: entry.isDirectory(),
  }));
}

function newestSourceMtime(dir: string): number {
  let newest = 0;
  const pending: SourceTreeEntry[] = [{ path: dir, isDirectory: true }];
  for (let visited = 0; visited < MAX_SOURCE_TREE_ENTRIES; visited++) {
    const entry = pending.pop();
    if (entry === undefined) return newest;
    if (entry.isDirectory) {
      pending.push(...readSourceTreeLevel(entry.path));
    } else if (isSourceFile(entry.path)) {
      newest = Math.max(newest, statSync(entry.path).mtimeMs);
    }
  }
  if (pending.length === 0) return newest;
  throw new Error(
    `source tree ${dir} has more than ${String(MAX_SOURCE_TREE_ENTRIES)} entries`
  );
}

function outputsAreFresh(outDir: string, sourceMtime: number): boolean {
  const outputs = [
    ...WORKER_BUNDLES.map((b) => b.out),
    ...WORKER_COPIES.map((c) => c.out),
    'sqlite3.wasm',
  ];
  return outputs.every((name) => mtimeOrZero(join(outDir, name)) > sourceMtime);
}

export async function buildSqlWorkers(
  options: SqlWorkersOptions
): Promise<number> {
  const { repoRoot, outDir, force = false } = options;
  const src = pkgSrc(repoRoot);
  if (
    !force &&
    outputsAreFresh(
      outDir,
      Math.max(newestSourceMtime(src), mtimeOrZero(import.meta.filename))
    )
  )
    return 0;

  mkdirSync(outDir, { recursive: true });
  for (const stale of STALE_WORKER_FILES) {
    removeTree(join(outDir, stale));
  }

  await Promise.all(
    WORKER_BUNDLES.map((bundle) =>
      build({
        configFile: false,
        base: './',
        logLevel: 'silent',
        publicDir: false,
        plugins: [
          workspaceExportsResolver({
            repoRoot,
            scopes: DEFAULT_WORKSPACE_SCOPES,
          }),
        ],
        build: {
          outDir,
          emptyOutDir: false,
          copyPublicDir: false,
          target: 'es2022',
          assetsInlineLimit: (path) => !path.endsWith('.wasm'),
          rolldownOptions: {
            input: join(src, bundle.entry),
            output: {
              format: 'es',
              entryFileNames: bundle.out,
              assetFileNames: '[name][extname]',
            },
          },
        },
      })
    )
  );

  removeTree(join(outDir, UNUSED_LIBRARY_WORKER_DIR));

  for (const copy of WORKER_COPIES) {
    copyFileSync(join(src, copy.from), join(outDir, copy.out));
  }

  copyFileSync(
    requirePkg(repoRoot).resolve('@sqlite.org/sqlite-wasm/sqlite3.wasm'),
    join(outDir, 'sqlite3.wasm')
  );

  return WORKER_BUNDLES.length + WORKER_COPIES.length + 1;
}

export function copySqliteWasmDist(options: SqliteWasmOptions): number {
  const { repoRoot, outDir } = options;
  const dist = join(
    dirname(
      requirePkg(repoRoot).resolve('@sqlite.org/sqlite-wasm/package.json')
    ),
    'dist'
  );
  mkdirSync(outDir, { recursive: true });

  let written = 0;
  for (const name of readdirSync(dist)) {
    if (name.endsWith('.map') || name.endsWith('.d.mts')) continue;
    const from = join(dist, name);
    const to = join(outDir, name);
    const source = statSync(from);
    if (
      existsSync(to) &&
      statSync(to).mtimeMs >= source.mtimeMs &&
      statSync(to).size === source.size
    ) {
      continue;
    }
    copyFileSync(from, to);
    written += 1;
  }
  return written;
}

export type SqliteWebAssetsOptions = {
  repoRoot: string;
  sqlWorkersDir: string;
  sqliteWasmDir?: string;
};

export type SqliteWebAssetsPlugin = Omit<Plugin, 'config'> & {
  config: () => Omit<UserConfig, 'plugins'>;
};

export function sqliteWebAssets(
  options: SqliteWebAssetsOptions
): SqliteWebAssetsPlugin {
  const { repoRoot, sqlWorkersDir, sqliteWasmDir } = options;
  const generatedDirs = [sqlWorkersDir, sqliteWasmDir].filter(
    (dir): dir is string => dir !== undefined
  );

  const emit = async (): Promise<readonly string[]> => {
    const emitted: string[] = [];
    const workers = await buildSqlWorkers({ repoRoot, outDir: sqlWorkersDir });
    if (workers > 0) {
      emitted.push(
        `${workers} → ${slashPath(relative(repoRoot, sqlWorkersDir))}`
      );
    }
    if (sqliteWasmDir !== undefined) {
      const wasm = copySqliteWasmDist({ repoRoot, outDir: sqliteWasmDir });
      if (wasm > 0) {
        emitted.push(
          `${wasm} → ${slashPath(relative(repoRoot, sqliteWasmDir))}`
        );
      }
    }
    return emitted;
  };

  return {
    name: 'sqlite-web-assets',

    config() {
      return {
        server: {
          watch: {
            ignored: generatedDirs.map((dir) => `${slashPath(dir)}/**`),
          },
        },
      };
    },

    async configResolved(config) {
      const emitted = await emit();
      if (emitted.length > 0) {
        config.logger.info(`sqlite-web assets: ${emitted.join(', ')}`, {
          timestamp: true,
        });
      }
    },
  };
}
