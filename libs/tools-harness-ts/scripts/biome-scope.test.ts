import { describe, expect, test } from 'bun:test';

import {
  dependencyClosure,
  directDependencies,
  scopedBiomeConfig,
  workspaceDeps,
} from './biome-scope';

const packages = new Map([
  ['@pkgs/a', { dir: 'pkgs/a', deps: ['@pkgs/b'] }],
  ['@pkgs/b', { dir: 'pkgs/b', deps: ['@pkgs/c', '@pkgs/a'] }],
  ['@pkgs/c', { dir: 'pkgs/c', deps: [] }],
  ['@libs/d', { dir: 'libs/d', deps: ['@pkgs/a'] }],
]);

describe('dependencyClosure', () => {
  test('follows declared deps transitively, through cycles', () => {
    expect([...dependencyClosure(packages, 'pkgs/a')].sort()).toEqual([
      'pkgs/a',
      'pkgs/b',
      'pkgs/c',
    ]);
  });

  test('a leaf keeps only itself', () => {
    expect([...dependencyClosure(packages, 'pkgs/c')]).toEqual(['pkgs/c']);
  });
});

describe('directDependencies', () => {
  test('includes self and direct deps while excluding transitive deps', () => {
    expect([...directDependencies(packages, 'libs/d')].sort()).toEqual([
      'libs/d',
      'pkgs/a',
    ]);
    expect([...directDependencies(packages, 'pkgs/a')].sort()).toEqual([
      'pkgs/a',
      'pkgs/b',
    ]);
  });
});

describe('scopedBiomeConfig plugin pruning', () => {
  const rootConfig = {
    root: true,
    files: { includes: ['**'] },
    plugins: [
      './bare.grit',
      {
        path: './client.grit',
        includes: [
          '**/apps/**/*.tsx',
          '**/libs/d/src/**/*.ts',
          '!**/pkgs/b/src/skip.ts',
          '!**/tests/**',
        ],
      },
      {
        path: './pkgs-only.grit',
        includes: ['**/pkgs/b/src/**/*.ts'],
      },
    ],
  };

  test('strips foreign workspace globs and drops unmatched or JSON-only plugins', () => {
    const pruned = scopedBiomeConfig(
      rootConfig,
      ['pkgs/a', 'pkgs/b', 'libs/d'],
      new Set(['libs/d']),
      { targetDir: 'libs/d', files: ['libs/d/src/index.ts'] }
    );
    expect(pruned.plugins).toEqual([
      './bare.grit',
      {
        path: './client.grit',
        includes: ['**/apps/**/*.tsx', '**/libs/d/src/**/*.ts', '!**/tests/**'],
      },
    ]);

    const jsonOnly = scopedBiomeConfig(
      rootConfig,
      ['pkgs/a', 'pkgs/b', 'libs/d'],
      new Set(['pkgs/a']),
      { targetDir: 'pkgs/a', files: ['pkgs/a/package.json'] }
    );
    expect(jsonOnly.plugins).toEqual([]);
  });
});

describe('scopedBiomeConfig', () => {
  test('force-ignores every package outside the closure, keeping the rest', () => {
    const root = { root: true, files: { includes: ['**', '!!**/dist'] } };
    const config = scopedBiomeConfig(
      root,
      ['pkgs/c', 'libs/d', 'pkgs/a'],
      new Set(['pkgs/a'])
    );
    expect(config).toEqual({
      root: true,
      files: { includes: ['**', '!!**/dist', '!!libs/d', '!!pkgs/c'] },
    });
  });
});

describe('workspaceDeps', () => {
  test('keeps workspace: versions from both dependency maps', () => {
    expect(
      workspaceDeps({
        dependencies: { '@pkgs/a': 'workspace:*', zod: 'catalog:' },
        devDependencies: { '@pkgs/b': 'workspace:^' },
      })
    ).toEqual(['@pkgs/a', '@pkgs/b']);
  });
});
