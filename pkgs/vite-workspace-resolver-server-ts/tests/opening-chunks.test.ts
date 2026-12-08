import { describe, expect, test } from 'bun:test';
import {
  openingChunkModules,
  openingChunks,
  staticModuleClosure,
} from '@pkgs/vite-workspace-resolver-server-ts/opening-chunks';

const GRAPH: Readonly<Record<string, readonly string[]>> = {
  '/src/root.ts': ['/feedback.ts', '/env.ts'],
  '/feedback.ts': ['/solid.js'],
  '/env.ts': ['/solid.js'],
  '/src/main.tsx': ['/env.ts', '/app.tsx'],
  '/app.tsx': ['/screen.tsx', '/solid.js'],
  '/screen.tsx': [],
  '/space.tsx': ['/board.tsx', '/screen.tsx'],
};
const importsOf = (id: string) => GRAPH[id] ?? [];

describe('openingChunkModules', () => {
  test('a closure follows static imports and survives cycles', () => {
    const cyclic = (id: string) => (id === 'a' ? ['b'] : ['a']);
    expect([...staticModuleClosure(['a'], cyclic)].sort()).toEqual(['a', 'b']);
  });

  test('the startup script keeps its own graph; the opening takes the rest of its own', () => {
    const groups = openingChunkModules({
      startup: '/src/root.ts',
      opening: '/src/main.tsx',
      importsOf,
    });
    expect([...groups.startup].sort()).toEqual([
      '/env.ts',
      '/feedback.ts',
      '/solid.js',
    ]);
    expect([...groups.opening].sort()).toEqual(['/app.tsx', '/screen.tsx']);
  });

  test('deferred modules stay out of both groups', () => {
    const groups = openingChunkModules({
      startup: '/src/root.ts',
      opening: '/src/main.tsx',
      importsOf,
    });
    for (const deferred of ['/space.tsx', '/board.tsx']) {
      expect(groups.startup.has(deferred)).toBe(false);
      expect(groups.opening.has(deferred)).toBe(false);
    }
  });
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readNested(root: unknown, keys: readonly string[]): unknown {
  let current: unknown = root;
  for (const key of keys) {
    if (!isRecord(current)) return undefined;
    current = Reflect.get(current, key);
  }
  return current;
}

function readOpeningGroup(
  plugin: ReturnType<typeof openingChunks>
): Record<string, unknown> {
  if (typeof plugin.config !== 'function') {
    throw new Error('openingChunks plugin must expose a config function');
  }
  const built: unknown = Reflect.apply(plugin.config, undefined, [
    {},
    { command: 'build', mode: 'production' },
  ]);
  const groups = readNested(built, [
    'build',
    'rolldownOptions',
    'output',
    'codeSplitting',
    'groups',
  ]);
  if (!Array.isArray(groups)) throw new Error('expected codeSplitting groups');
  const found = groups.find(
    (entry): entry is Record<string, unknown> =>
      isRecord(entry) && Reflect.get(entry, 'name') === 'opening'
  );
  if (found === undefined) throw new Error('expected opening group');
  return found;
}

describe('openingChunks', () => {
  test('sets maxSize on the opening group only when maxOpeningChunkSize is given', () => {
    const bounded = readOpeningGroup(
      openingChunks({
        startup: '/src/root.ts',
        opening: '/src/main.tsx',
        maxOpeningChunkSize: 450_000,
      })
    );
    expect(bounded['maxSize']).toBe(450_000);

    const unbounded = readOpeningGroup(
      openingChunks({
        startup: '/src/root.ts',
        opening: '/src/main.tsx',
      })
    );
    expect(Object.hasOwn(unbounded, 'maxSize')).toBe(false);
  });
});
