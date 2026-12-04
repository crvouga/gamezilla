import { dirname, join, resolve } from 'node:path';

const ROOT_MARKERS = [
  'package.json',
  'turbo.json',
  'apps/product-ts/package.json',
] as const;

function ancestorsOf(start: string): readonly string[] {
  const chain = [start];
  let current = start;
  for (let step = 0; step < start.length; step++) {
    const parent = dirname(current);
    if (parent === current) break;
    chain.push(parent);
    current = parent;
  }
  return chain;
}

function hasRootMarkers(
  candidate: string,
  pathExists: (path: string) => boolean
): boolean {
  return ROOT_MARKERS.every((marker) => pathExists(join(candidate, marker)));
}

export function resolveDevRepoRoot(
  startDir: string,
  pathExists: (path: string) => boolean
): string {
  const root = ancestorsOf(resolve(startDir)).find((candidate) =>
    hasRootMarkers(candidate, pathExists)
  );
  if (root === undefined)
    throw new Error(`Unable to find the repository root from ${startDir}`);
  return root;
}
