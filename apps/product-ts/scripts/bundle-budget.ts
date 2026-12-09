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

const STATIC_CHUNK_IMPORT = /(?:\bfrom|\bimport)\s*["']\.\/([^"']+\.js)["']/g;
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

type CycleSearchContext = {
  readonly importsByPath: ReadonlyMap<string, readonly string[]>;
  readonly maxSteps: number;
  readonly state: Map<string, 1 | 2>;
  readonly seenCycles: Set<string>;
  readonly cycles: (readonly string[])[];
};

function recordCycle(
  trail: readonly string[],
  target: string,
  ctx: CycleSearchContext
): void {
  const startIdx = trail.indexOf(target);
  if (startIdx < 0) return;
  const cycle = [...trail.slice(startIdx), target];
  const key = cycle.join(' -> ');
  if (ctx.seenCycles.has(key)) return;
  ctx.seenCycles.add(key);
  ctx.cycles.push(cycle);
}

function collectCyclesFrom(start: string, ctx: CycleSearchContext): void {
  const stack: { readonly node: string; nextIndex: number }[] = [
    { node: start, nextIndex: 0 },
  ];
  const trail: string[] = [start];
  ctx.state.set(start, 1);
  for (let step = 0; step < ctx.maxSteps && stack.length > 0; step += 1) {
    const top = stack[stack.length - 1];
    if (top === undefined) break;
    const deps = ctx.importsByPath.get(top.node) ?? [];
    if (top.nextIndex >= deps.length) {
      stack.pop();
      trail.pop();
      ctx.state.set(top.node, 2);
      continue;
    }
    const next = deps[top.nextIndex];
    top.nextIndex += 1;
    if (next === undefined || !ctx.importsByPath.has(next)) continue;
    const nextState = ctx.state.get(next);
    if (nextState === 1) {
      recordCycle(trail, next, ctx);
    } else if (nextState === undefined) {
      ctx.state.set(next, 1);
      trail.push(next);
      stack.push({ node: next, nextIndex: 0 });
    }
  }
}

export function staticChunkImportCycles(
  files: readonly BundleFile[]
): readonly (readonly string[])[] {
  const importsByPath = new Map(
    files.map((file) => [file.path, file.imports ?? []])
  );
  const totalEdges = files.reduce(
    (sum, file) => sum + (file.imports?.length ?? 0),
    0
  );
  const ctx: CycleSearchContext = {
    importsByPath,
    maxSteps: 2 * files.length + totalEdges + 1,
    state: new Map<string, 1 | 2>(),
    seenCycles: new Set<string>(),
    cycles: [],
  };
  for (const start of [...importsByPath.keys()].sort()) {
    if (!ctx.state.has(start)) collectCyclesFrom(start, ctx);
  }
  return ctx.cycles;
}

export function bundleBudgetViolations(
  files: readonly BundleFile[],
  html: string,
  budgets: readonly BundleBudget[] = BUNDLE_BUDGETS
): readonly string[] {
  const sizeViolations = budgets.flatMap((budget) => {
    const bytes = budget.measure(files, html);
    return bytes > budget.maxBytes
      ? [
          `${budget.name}: ${bytes} bytes exceeds the ${budget.maxBytes} byte budget by ${bytes - budget.maxBytes} — lazy-load what the opening screen does not need (deferredComponent / deferredModule) instead of raising the budget`,
        ]
      : [];
  });
  const cycleViolations = staticChunkImportCycles(files).map(
    (cycle) =>
      `circular static chunk import: ${cycle.join(' -> ')} — split chunks along acyclic dependency boundaries so module initialization cannot crash at startup`
  );
  return [...sizeViolations, ...cycleViolations];
}
