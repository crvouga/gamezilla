import { describe, expect, test } from 'bun:test';
import {
  openingChunkModules,
  openingChunks,
  partitionOpeningModules,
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

function bucketNumber(name: string | undefined): number {
  const match = /^opening-(\d+)$/.exec(name ?? '');
  if (match === null)
    throw new Error(`unexpected bucket name: ${String(name)}`);
  return Number.parseInt(match[1] ?? '', 10);
}

describe('partitionOpeningModules', () => {
  test('splits acyclic dependencies into strictly ordered buckets with zero circular chunk imports', () => {
    const graph: Readonly<Record<string, readonly string[]>> = {
      '/entry-a.ts': ['/mid-b.ts', '/mid-c.ts'],
      '/mid-b.ts': ['/leaf-d.ts'],
      '/mid-c.ts': ['/leaf-d.ts', '/leaf-e.ts'],
      '/leaf-d.ts': [],
      '/leaf-e.ts': [],
    };
    const modules = new Set(Object.keys(graph));
    const buckets = partitionOpeningModules({
      modules,
      importsOf: (id) => graph[id] ?? [],
      sizeOf: () => 100,
      maxChunkSize: 150,
    });
    expect(new Set(buckets.values()).size).toBeGreaterThan(1);
    for (const [node, deps] of Object.entries(graph)) {
      const fromBucket = bucketNumber(buckets.get(node));
      for (const dep of deps) {
        expect(fromBucket).toBeGreaterThanOrEqual(
          bucketNumber(buckets.get(dep))
        );
      }
    }
  });

  test('keeps mutually cyclic modules in the same chunk instead of creating cross-chunk cycles', () => {
    const graph: Readonly<Record<string, readonly string[]>> = {
      '/top.ts': ['/cycle-a.ts'],
      '/cycle-a.ts': ['/cycle-b.ts', '/leaf.ts'],
      '/cycle-b.ts': ['/cycle-a.ts'],
      '/leaf.ts': [],
    };
    const modules = new Set(Object.keys(graph));
    const buckets = partitionOpeningModules({
      modules,
      importsOf: (id) => graph[id] ?? [],
      sizeOf: () => 100,
      maxChunkSize: 120,
    });
    expect(buckets.get('/cycle-a.ts')).toBe(buckets.get('/cycle-b.ts'));
    expect(bucketNumber(buckets.get('/top.ts'))).toBeGreaterThanOrEqual(
      bucketNumber(buckets.get('/cycle-a.ts'))
    );
    expect(bucketNumber(buckets.get('/cycle-a.ts'))).toBeGreaterThanOrEqual(
      bucketNumber(buckets.get('/leaf.ts'))
    );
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
      isRecord(entry) &&
      (Reflect.get(entry, 'name') === 'opening' ||
        Reflect.get(entry, 'debugName') === 'opening')
  );
  if (found === undefined) throw new Error('expected opening group');
  return found;
}

describe('openingChunks', () => {
  test('partitions opening modules via acyclic bucket names instead of Rolldown maxSize', () => {
    const bounded = readOpeningGroup(
      openingChunks({
        startup: '/src/root.ts',
        opening: '/src/main.tsx',
        maxOpeningChunkSize: 450_000,
      })
    );
    expect(typeof bounded['name']).toBe('function');
    expect(bounded['debugName']).toBe('opening');
    expect(bounded['includeDependenciesRecursively']).toBe(false);
    expect(Object.hasOwn(bounded, 'maxSize')).toBe(false);

    const unbounded = readOpeningGroup(
      openingChunks({
        startup: '/src/root.ts',
        opening: '/src/main.tsx',
      })
    );
    expect(unbounded['name']).toBe('opening');
    expect(Object.hasOwn(unbounded, 'maxSize')).toBe(false);
  });
});
