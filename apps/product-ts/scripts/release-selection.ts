import { resolve, sep } from 'node:path';
import type { Environment } from './health-hosts';
import { hostSkips } from './health-hosts';
import { allSpecs } from './health-scope';

export const RELEASE_ENVIRONMENT: Environment = {
  production: false,
  observability: false,
  deployment: false,
};

export function releaseSpecs(): readonly string[] {
  const disposable = [
    'runtime/reopen-sokoban-position',
    'billing/open-provider-pages',
  ].map((name) => resolve(import.meta.dir, `../../../specs/${name}.feature`));
  return [...allSpecs(), ...disposable].filter((path) => {
    if (!path.endsWith('.feature')) return false;
    const uri = path
      .slice(path.indexOf(`${sep}specs${sep}`) + 1)
      .split(sep)
      .join('/');
    return !hostSkips(RELEASE_ENVIRONMENT, uri).wholeFeature;
  });
}

export function parseReleasePart(
  argv: readonly string[]
): { readonly part: number; readonly parts: number } | null {
  for (const arg of argv) {
    const match = /^--part=(\d+)\/(\d+)$/.exec(arg);
    if (match === null) continue;
    const part = Number(match[1]);
    const parts = Number(match[2]);
    if (parts < 1 || part >= parts)
      throw new Error(`${arg} is not a part of a split into ${parts}`);
    return { part, parts };
  }
  return null;
}

export function splitReleaseSpecs(
  specs: readonly string[],
  parts: number,
  weigh: (spec: string) => number
): string[][] {
  const shares = Array.from(
    { length: parts },
    (): { weight: number; specs: string[] } => ({ weight: 0, specs: [] })
  );
  const ordered = [...specs]
    .map((spec) => ({ spec, weight: Math.max(1, weigh(spec)) }))
    .sort(
      (a, b) =>
        b.weight - a.weight || (a.spec < b.spec ? -1 : a.spec > b.spec ? 1 : 0)
    );
  for (const { spec, weight } of ordered) {
    const lightest = shares.reduce((best, share) =>
      share.weight < best.weight ? share : best
    );
    lightest.specs.push(spec);
    lightest.weight += weight;
  }
  return shares.map((share) => share.specs.sort());
}
