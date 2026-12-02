// @io-wall-ok filesystem
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dirname, join as joinPosix, normalize } from 'node:path/posix';
import { present } from '@pkgs/assert-root-shared-ts/present';

const GRAPH_FILE = /\.(?:[cm]?[jt]sx?|css|svg|png|jpe?g|webp|woff2?|ttf)$/;
const TEXT_FILE = /\.(?:[cm]?[jt]sx?|css)$/;
const CSS_URL = /url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g;
const TEST_FILE = /\.test\.[cm]?[jt]sx?$/;
const SPECIFIER =
  /(?:from\s*|import\s*\(\s*|require\(\s*|import\s+|new\s+URL\s*\(\s*|@import\s+)['"]([^'"]+)['"]/g;
const WORKSPACE_SPECIFIER = /^@(apps|libs|pkgs)\/([^/]+)\/(.+)$/;
const TIERS = ['apps', 'libs', 'pkgs'] as const;
const MAX_DIRECTORY_VISITS = Number.MAX_SAFE_INTEGER;
const MAX_REACH_POPS = Number.MAX_SAFE_INTEGER;

export type FileReach = {
  readonly file: string;
  readonly packages: number;
};

const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  '.cache',
  'dist',
  '.git',
  '.turbo',
  '.build',
]);

function collectDirectory(
  root: string,
  dir: string,
  files: Set<string>,
  pending: string[]
): void {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name))
        pending.push(`${dir}/${entry.name}`);
    } else if (entry.isFile() && GRAPH_FILE.test(entry.name))
      files.add(`${dir}/${entry.name}`);
  }
}

function sourceFiles(root: string): Set<string> {
  const files = new Set<string>();
  const pending: string[] = [...TIERS];
  for (let visit = 0; visit < MAX_DIRECTORY_VISITS; visit++) {
    const dir = pending.pop();
    if (dir === undefined) return files;
    collectDirectory(root, dir, files, pending);
  }
  throw new Error('source tree walk exceeded its directory bound');
}

function resolveSpecifier(
  from: string,
  specifier: string,
  resolveBase: (base: string) => string | undefined
): string | undefined {
  if (specifier.startsWith('.'))
    return resolveBase(normalize(joinPosix(dirname(from), specifier)));
  const match = WORKSPACE_SPECIFIER.exec(specifier);
  if (match === null) return undefined;
  const dir = `${match[1]}/${match[2]}`;
  return (
    resolveBase(`${dir}/src/${match[3]}`) ??
    resolveBase(`${dir}/scripts/${match[3]}`)
  );
}

export type ImportGraph = {
  readonly importersOf: ReadonlyMap<string, ReadonlySet<string>>;
};

const MODULE_SUFFIXES = [
  '',
  '.ts',
  '.tsx',
  '.d.ts',
  '.mts',
  '.js',
  '.cjs',
  '/index.ts',
  '/index.tsx',
];

function moduleResolver(files: ReadonlySet<string>) {
  const cache = new Map<string, string | undefined>();
  return (base: string): string | undefined => {
    if (cache.has(base)) return cache.get(base);
    const resolved = MODULE_SUFFIXES.map((suffix) => base + suffix).find(
      (candidate) => files.has(candidate)
    );
    cache.set(base, resolved);
    return resolved;
  };
}

function importedTargets(
  file: string,
  content: string,
  resolveBase: (base: string) => string | undefined
): string[] {
  const specifiers = [
    ...content.matchAll(SPECIFIER),
    ...(file.endsWith('.css') ? content.matchAll(CSS_URL) : []),
  ];
  return specifiers.flatMap(([, specifier]) => {
    const target = resolveSpecifier(
      file,
      present(specifier, 'specifier'),
      resolveBase
    );
    return target === undefined || target === file ? [] : [target];
  });
}

export function buildImportGraph(
  files: ReadonlySet<string>,
  read: (file: string) => string
): ImportGraph {
  const resolveBase = moduleResolver(files);
  const importersOf = new Map<string, Set<string>>();
  for (const file of files) {
    if (!TEXT_FILE.test(file)) continue;
    for (const target of importedTargets(file, read(file), resolveBase)) {
      const importers = importersOf.get(target) ?? new Set<string>();
      importers.add(file);
      importersOf.set(target, importers);
    }
  }
  return { importersOf };
}

export function readImportGraph(root: string): ImportGraph {
  return buildImportGraph(sourceFiles(root), (file) =>
    readFileSync(join(root, file), 'utf8')
  );
}

function packageOf(file: string): string {
  return file.split('/').slice(0, 2).join('/');
}

export function fileReach(graph: ImportGraph, file: string): FileReach {
  return present(
    fileReachWithin(graph, file, Number.POSITIVE_INFINITY),
    'fileReachWithin(graph, file, Number.POSITIVE_INFINITY)'
  );
}

type Reach = {
  readonly reached: Set<string>;
  readonly packages: Set<string>;
  readonly queue: string[];
};

function admitImporter(
  reach: Reach,
  importer: string,
  maximum: number
): boolean {
  if (reach.reached.has(importer)) return true;
  reach.reached.add(importer);
  reach.packages.add(packageOf(importer));
  if (reach.packages.size > maximum) return false;
  if (!TEST_FILE.test(importer)) reach.queue.push(importer);
  return true;
}

function admitImporters(
  reach: Reach,
  importers: ReadonlySet<string>,
  maximum: number
): boolean {
  for (const importer of importers)
    if (!admitImporter(reach, importer, maximum)) return false;
  return true;
}

export function fileReachWithin(
  graph: ImportGraph,
  file: string,
  maximum: number
): FileReach | null {
  const reach: Reach = {
    reached: new Set([file]),
    packages: new Set([packageOf(file)]),
    queue: [file],
  };
  if (reach.packages.size > maximum) return null;
  for (let pop = 0; pop < MAX_REACH_POPS; pop++) {
    const next = reach.queue.pop();
    if (next === undefined) return { file, packages: reach.packages.size };
    if (
      !admitImporters(reach, graph.importersOf.get(next) ?? new Set(), maximum)
    )
      return null;
  }
  throw new Error(`reach from ${file} exceeded its pop bound`);
}
