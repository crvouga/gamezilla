import { describe, expect, test } from 'bun:test';
import {
  openingChunkModules,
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

  test('a later shared root keeps those opening modules out of the opening chunk', () => {
    const graph: Readonly<Record<string, readonly string[]>> = {
      ...GRAPH,
      '/src/ios-create-local-space.ts': ['/screen.tsx', '/mutation.ts'],
      '/mutation.ts': [],
    };
    const groups = openingChunkModules({
      startup: '/src/root.ts',
      opening: '/src/main.tsx',
      shared: ['/src/ios-create-local-space.ts'],
      importsOf: (id) => graph[id] ?? [],
    });
    expect([...groups.shared].sort()).toEqual(['/screen.tsx']);
    expect(groups.opening.has('/screen.tsx')).toBe(false);
    expect(groups.opening.has('/app.tsx')).toBe(true);
    expect(groups.startup.has('/solid.js')).toBe(true);
    expect(groups.shared.has('/mutation.ts')).toBe(false);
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
