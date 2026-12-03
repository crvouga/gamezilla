export type BundleFile = {
  readonly path: string;
  readonly bytes: number;
  readonly imports?: readonly string[];
};

export type BundleBudget = {
  readonly name: string;
  readonly maxBytes: number;
  readonly measure: (files: readonly BundleFile[], html: string) => number;
};

const REFERENCE = /(?:src|href)="\/([^"]+\.(?:js|css|woff2))"/g;

export function openingDocumentPaths(html: string): readonly string[] {
  return [...new Set([...html.matchAll(REFERENCE)].map((m) => m[1] ?? ''))];
}

const STATIC_CHUNK_IMPORT = /(?:\bfrom|\bimport)\s*"\.\/([^"]+\.js)"/g;
const APPLICATION_CHUNK = /^assets\/main-[^/]+\.js$/;

export function staticChunkImports(source: string): readonly string[] {
  return [
    ...new Set(
      [...source.matchAll(STATIC_CHUNK_IMPORT)].map(
        (m) => `assets/${m[1] ?? ''}`
      )
    ),
  ];
}

function startupClosureBytes(files: readonly BundleFile[]): number {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const reached = new Set<string>();
  let layer = files
    .filter((file) => APPLICATION_CHUNK.test(file.path))
    .map((file) => file.path);
  for (let depth = 0; depth <= files.length && layer.length > 0; depth++) {
    const fresh = [...new Set(layer)].filter((path) => !reached.has(path));
    for (const path of fresh) reached.add(path);
    layer = fresh.flatMap((path) => byPath.get(path)?.imports ?? []);
  }
  return totalBytes(files, (path) => reached.has(path));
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
