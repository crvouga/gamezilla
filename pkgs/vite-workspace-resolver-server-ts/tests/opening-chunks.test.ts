import { describe, expect, test } from 'bun:test';
import {
  openingChunkModules,
  staticModuleClosure,
} from '@pkgs/vite-workspace-resolver-server-ts/opening-chunks';

/** root.ts → feedback, env; main.tsx → env, app → screen; app defers space. */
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
