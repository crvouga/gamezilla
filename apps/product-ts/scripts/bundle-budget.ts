import { EXPERIENCE_TARGETS } from '@pkgs/observability-root-shared-ts/experience-metrics';

export type BundleFile = {
  readonly path: string;
  readonly bytes: number;
  readonly imports?: readonly string[];
  readonly preloads?: Readonly<Record<string, readonly string[]>>;
};

export type BundleBudget = {
  readonly name: string;
  readonly maxBytes: number;
  readonly measure: (files: readonly BundleFile[], html: string) => number;
};

const REFERENCE = /(?:src|href)="\/([^"]+\.(?:js|css|woff2))"/g;
const CODE_ASSET = /\.(?:m?js|css)$/;

const STARTUP_CODE_LIMIT =
  EXPERIENCE_TARGETS.find((target) => target.id === 'startup-code-size')
    ?.limit ?? 2_000_000;

export function openingDocumentPaths(html: string): readonly string[] {
  return [...new Set([...html.matchAll(REFERENCE)].map((m) => m[1] ?? ''))];
}

const STATIC_CHUNK_IMPORT = /(?:\bfrom|\bimport)\s*"\.\/([^"]+\.js)"/g;
const VITE_MAP_DEPS_TABLE = /__vite__mapDeps.*?\(m\.f=\[([^\]]+)\]\)/s;
const VITE_PRELOAD_CALL =
  /import\((?:["'`])\.\/([^"'`]+\.js)(?:["'`])\)(?:(?!import\(|__vite__mapDeps)[\s\S]){0,120}?,\s*__vite__mapDeps\(\[([0-9,\s]+)\]\)/g;
const APPLICATION_CHUNK = /^assets\/main-[^/]+\.js$/;
const STARTUP_BOOT_CHUNKS: readonly RegExp[] = [
  APPLICATION_CHUNK,
  /^assets\/app-subs(?!-mutations-)(?:-boot)?-[^/]+\.js$/,
  /^assets\/create-local-sync-engine-[^/]+\.js$/,
];

export function staticChunkImports(source: string): readonly string[] {
  return [
    ...new Set(
      [...source.matchAll(STATIC_CHUNK_IMPORT)].map(
        (m) => `assets/${m[1] ?? ''}`
      )
    ),
  ];
}

export function dynamicChunkPreloads(
  source: string
): Readonly<Record<string, readonly string[]>> {
  const tableMatch = VITE_MAP_DEPS_TABLE.exec(source);
  if (tableMatch === null) return {};
  const table = [...(tableMatch[1] ?? '').matchAll(/"([^"]+)"/g)].map(
    (m) => m[1] ?? ''
  );
  if (table.length === 0) return {};
  const result: Record<string, readonly string[]> = {};
  for (const match of source.matchAll(VITE_PRELOAD_CALL)) {
    const target = `assets/${match[1] ?? ''}`;
    const deps = (match[2] ?? '')
      .split(',')
      .map((raw) => table[Number.parseInt(raw.trim(), 10)])
      .filter((dep): dep is string => dep !== undefined && dep.length > 0);
    if (deps.length > 0) result[target] = [...new Set(deps)];
  }
  return result;
}

function reachablePaths(
  files: readonly BundleFile[],
  seeds: readonly string[]
): ReadonlySet<string> {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const reached = new Set<string>();
  let layer = [...seeds];
  for (let depth = 0; depth <= files.length && layer.length > 0; depth++) {
    const fresh = [...new Set(layer)].filter((path) => !reached.has(path));
    for (const path of fresh) reached.add(path);
    layer = fresh.flatMap((path) => byPath.get(path)?.imports ?? []);
  }
  return reached;
}

function startupClosureBytes(files: readonly BundleFile[]): number {
  const seeds = files
    .filter((file) => APPLICATION_CHUNK.test(file.path))
    .map((file) => file.path);
  const reached = reachablePaths(files, seeds);
  return totalBytes(files, (path) => reached.has(path));
}

export function startupCodeBudgetBytes(
  files: readonly BundleFile[],
  html: string
): number {
  const bootEntries = files
    .filter((file) => STARTUP_BOOT_CHUNKS.some((re) => re.test(file.path)))
    .map((file) => file.path);
  const preloaded = files.flatMap((file) =>
    bootEntries.flatMap((entry) => file.preloads?.[entry] ?? [])
  );
  const seeds = [
    ...openingDocumentPaths(html),
    ...bootEntries,
    ...preloaded,
  ].filter((path) => CODE_ASSET.test(path));
  const reached = reachablePaths(files, seeds);
  return totalBytes(
    files,
    (path) => reached.has(path) && CODE_ASSET.test(path)
  );
}

function totalBytes(
  files: readonly BundleFile[],
  wanted: (path: string) => boolean
): number {
  return files
    .filter((file) => wanted(file.path))
    .reduce((sum, file) => sum + file.bytes, 0);
}

export const BUNDLE_BUDGETS: readonly BundleBudget[] = [
  {
    name: 'opening document: decoded bytes of every script, stylesheet and font the first HTML references',
    maxBytes: 1_100_000,
    measure: (files, html) => {
      const referenced = new Set(openingDocumentPaths(html));
      return totalBytes(files, (path) => referenced.has(path));
    },
  },
  {
    name: 'application chunk: decoded bytes of the chunk the opening screen loads before the app is usable',
    maxBytes: 1_150_000,
    measure: (files) =>
      totalBytes(files, (path) => APPLICATION_CHUNK.test(path)),
  },
  {
    name: 'startup closure: decoded bytes of the application chunk and every chunk it imports statically',
    maxBytes: 2_700_000,
    measure: startupClosureBytes,
  },
  {
    name: 'startup code: decoded bytes of every JS and CSS file loaded before the app is usable (startup-code-size SLO)',
    maxBytes: STARTUP_CODE_LIMIT,
    measure: startupCodeBudgetBytes,
  },
  {
    name: 'any single deferred chunk',
    maxBytes: 600_000,
    measure: (files, html) => {
      const referenced = new Set(openingDocumentPaths(html));
      return Math.max(
        0,
        ...files
          .filter(
            (file) =>
              /^assets\/.+\.js$/.test(file.path) &&
              !referenced.has(file.path) &&
              !APPLICATION_CHUNK.test(file.path)
          )
          .map((file) => file.bytes)
      );
    },
  },
];

export function bundleBudgetViolations(
  files: readonly BundleFile[],
  html: string,
  budgets: readonly BundleBudget[] = BUNDLE_BUDGETS
): readonly string[] {
  return budgets.flatMap((budget) => {
    const bytes = budget.measure(files, html);
    return bytes > budget.maxBytes
      ? [
          `${budget.name}: ${bytes} bytes exceeds the ${budget.maxBytes} byte budget by ${bytes - budget.maxBytes} — lazy-load what the opening screen does not need (deferredComponent / deferredModule) instead of raising the budget`,
        ]
      : [];
  });
}

type DfsFrame = {
  readonly node: string;
  readonly neighbors: readonly string[];
  nextIndex: number;
};

type CycleStepContext = {
  readonly top: DfsFrame;
  readonly stack: DfsFrame[];
  readonly state: Map<string, 1 | 2>;
  readonly importsByPath: ReadonlyMap<string, readonly string[]>;
};

type CycleScanContext = {
  readonly start: BundleFile;
  readonly state: Map<string, 1 | 2>;
  readonly importsByPath: ReadonlyMap<string, readonly string[]>;
  readonly seen: Set<string>;
  readonly cycles: string[];
  readonly maxSteps: number;
};

function formatChunkCycle(
  stack: readonly DfsFrame[],
  target: string
): string | null {
  const start = stack.findIndex((frame) => frame.node === target);
  if (start === -1) return null;
  const loop = [...stack.slice(start).map((frame) => frame.node), target];
  return `Circular static chunk import: ${loop.join(' -> ')}`;
}

function advanceCycleFrame(ctx: CycleStepContext): string | null {
  const next = ctx.top.neighbors[ctx.top.nextIndex];
  if (next === undefined) {
    ctx.stack.pop();
    ctx.state.set(ctx.top.node, 2);
    return null;
  }
  ctx.top.nextIndex += 1;
  const nextState = ctx.state.get(next);
  if (nextState === 1) return formatChunkCycle(ctx.stack, next);
  if (nextState === 2) return null;
  const neighbors = ctx.importsByPath.get(next);
  if (neighbors === undefined) return null;
  ctx.state.set(next, 1);
  ctx.stack.push({ node: next, neighbors, nextIndex: 0 });
  return null;
}

function scanCyclesFrom(ctx: CycleScanContext): void {
  const stack: DfsFrame[] = [
    { node: ctx.start.path, neighbors: ctx.start.imports ?? [], nextIndex: 0 },
  ];
  ctx.state.set(ctx.start.path, 1);
  for (let step = 0; step < ctx.maxSteps; step += 1) {
    const top = stack.at(-1);
    if (top === undefined) return;
    const cycle = advanceCycleFrame({
      top,
      stack,
      state: ctx.state,
      importsByPath: ctx.importsByPath,
    });
    if (cycle !== null && !ctx.seen.has(cycle)) {
      ctx.seen.add(cycle);
      ctx.cycles.push(cycle);
    }
  }
}

export function chunkImportCycles(
  files: readonly BundleFile[]
): readonly string[] {
  const jsFiles = files.filter((file) => file.path.endsWith('.js'));
  const importsByPath = new Map(
    jsFiles.map((file) => [file.path, file.imports ?? []])
  );
  const edgeCount = jsFiles.reduce(
    (sum, file) => sum + (file.imports?.length ?? 0),
    0
  );
  const maxSteps = 2 * jsFiles.length + edgeCount + 1;
  const state = new Map<string, 1 | 2>();
  const seen = new Set<string>();
  const cycles: string[] = [];
  for (const file of jsFiles) {
    if (!state.has(file.path)) {
      scanCyclesFrom({
        start: file,
        state,
        importsByPath,
        seen,
        cycles,
        maxSteps,
      });
    }
  }
  return cycles;
}
