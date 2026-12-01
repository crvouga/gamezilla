export type BundleFile = { readonly path: string; readonly bytes: number };

export type BundleBudget = {
  readonly name: string;
  readonly maxBytes: number;
  readonly measure: (files: readonly BundleFile[], html: string) => number;
};

const REFERENCE = /(?:src|href)="\/([^"]+\.(?:js|css|woff2))"/g;

export function openingDocumentPaths(html: string): readonly string[] {
  return [...new Set([...html.matchAll(REFERENCE)].map((m) => m[1] ?? ''))];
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
    maxBytes: 1_500_000,
    measure: (files) =>
      totalBytes(files, (path) => /^assets\/main-[^/]+\.js$/.test(path)),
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
              !/^assets\/main-[^/]+\.js$/.test(file.path)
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
