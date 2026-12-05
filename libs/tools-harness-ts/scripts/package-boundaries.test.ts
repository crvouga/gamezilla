import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  categoryViolations,
  familyMayDependOn,
  familyOf,
} from './package-boundaries';

const lib = { tier: 'libs', sources: [] };

// regression: external-workspace-category
test('upstream workspace packages do not adopt product package categories', () => {
  expect(
    categoryViolations(
      {
        name: '@libs/tools-harness-ts',
        category: 'harness',
        devDependencies: { '@upstream/tooling': 'workspace:*' },
      },
      { tier: 'libs', sources: [] }
    )
  ).toEqual([]);
  expect(
    categoryViolations(
      {
        name: '@libs/tools-harness-ts',
        category: 'harness',
        devDependencies: { '@pkgs/missing-category': 'workspace:*' },
      },
      { tier: 'libs', sources: [] }
    )
  ).toEqual([
    'devDependencies names @pkgs/missing-category, whose name spells no category',
  ]);
  expect(
    categoryViolations(
      {
        name: '@libs/x-client-ts',
        category: 'client',
        dependencies: { '@libs/identity': 'workspace:*' },
      },
      { tier: 'libs', sources: [], neutral: new Set(['@libs/identity']) }
    )
  ).toEqual([]);
});

describe('package categories', () => {
  test('a package declares a category', () => {
    expect(categoryViolations({ name: '@libs/x-client' }, lib)).toEqual([
      'package.json declares no category (one of client, server, isomorphic, harness)',
    ]);
  });

  test('client and server never meet; isomorphic depends on isomorphic only', () => {
    const deps = (category: string, dep: string) =>
      categoryViolations(
        {
          name: `@libs/x-${category === 'isomorphic' ? 'shared' : category}`,
          category,
          dependencies: { [dep]: 'workspace:*' },
        },
        lib
      );
    expect(deps('client', '@libs/y-server')).toEqual([
      'client package depends on server @libs/y-server',
    ]);
    expect(deps('server', '@libs/y-client')).toEqual([
      'server package depends on client @libs/y-client',
    ]);
    expect(deps('isomorphic', '@libs/y-client')).toEqual([
      'isomorphic package depends on client @libs/y-client',
    ]);
    expect(deps('isomorphic', '@libs/y-server')).toEqual([
      'isomorphic package depends on server @libs/y-server',
    ]);
    expect(deps('client', '@libs/y-shared')).toEqual([]);
    expect(deps('harness', '@libs/y-server')).toEqual([]);
  });
});

describe('package categories: harnesses and sources', () => {
  test('only a harness depends on a harness, even for tests', () => {
    expect(
      categoryViolations(
        {
          name: '@libs/x-client',
          category: 'client',
          devDependencies: { '@libs/y-harness': 'workspace:*' },
        },
        lib
      )
    ).toEqual([
      'devDependencies names harness @libs/y-harness: only a harness depends on a harness',
    ]);
    expect(
      categoryViolations(
        {
          name: '@libs/x-client',
          category: 'client',
          devDependencies: { '@libs/y-server': 'workspace:*' },
        },
        lib
      )
    ).toEqual([]);
  });

  test('isomorphic source loads nothing that runs on one side only', () => {
    const sources = [
      { path: 'src/a.ts', text: "import { createSignal } from 'solid-js';\n" },
      { path: 'src/b.ts', text: "import { readFileSync } from 'node:fs';\n" },
      { path: 'src/c.ts', text: "import type { JSX } from 'solid-js';\n" },
    ];
    expect(
      categoryViolations(
        { name: '@libs/x-shared', category: 'isomorphic' },
        { ...lib, sources }
      )
    ).toEqual([
      'src/a.ts loads solid-js, which does not run everywhere',
      'src/b.ts loads node:fs, which does not run everywhere',
    ]);
  });
});

describe('package families', () => {
  test('families group a sub across its slices', () => {
    expect(familyOf('@libs/chess-puzzle-client-ts')).toBe('chess');
    expect(familyOf('@libs/app-config-shared-ts')).toBe('app-config');
    expect(familyOf('@libs/app-root-client-ts')).toBe('app');
    expect(familyOf('@libs/user-search-client-ts')).toBe('user-search');
    expect(familyOf('@pkgs/ui-root-client-ts')).toBeUndefined();
  });

  test('sub is the algebra family and chess-game-shared stays chess', () => {
    expect(familyOf('@libs/sub-shared-ts')).toBe('sub');
    expect(familyOf('@libs/sub-client-ts')).toBe('sub');
    expect(familyOf('@libs/chess-game-shared-ts')).toBe('chess');
    for (const dependency of [
      'billing',
      'chess',
      'friends',
      'games',
      'notifications',
      'profile',
      'search',
      'spaces',
      'user-search',
      'runtime',
      'app',
      'harness',
    ]) {
      expect(familyMayDependOn('sub', dependency)).toBe(false);
    }
    expect(familyMayDependOn('chess', 'sub')).toBe(true);
  });
});

// regression: package-category-source-import-bypass
test('source imports cannot hide a forbidden runtime in devDependencies or syntax', () => {
  const imports = [
    'import { api } from "@libs/y-server/api";',
    'export { api } from "@libs/y-server/api";',
    'const api = import(`@libs/y-server/api`);',
    'const api = require("@libs/y-server/api");',
    'import api = require("@libs/y-server/api");',
  ];
  for (const text of imports) {
    expect(
      categoryViolations(
        {
          name: '@libs/x-client',
          category: 'client',
          devDependencies: { '@libs/y-server': 'workspace:*' },
        },
        { ...lib, sources: [{ path: 'src/index.ts', text }] }
      )
    ).toEqual(['src/index.ts: client source imports server @libs/y-server']);
  }
  expect(
    categoryViolations(
      { name: '@libs/x-client', category: 'client' },
      {
        ...lib,
        sources: [
          {
            path: 'src/index.ts',
            text: '// import "@libs/y-server/api";\nconst text = "require(\\"@libs/y-server/api\\")";',
          },
        ],
      }
    )
  ).toEqual([]);
});

test('flat package sources do not grow another layer hierarchy', () => {
  expect(
    categoryViolations(
      { name: '@libs/x-shared', category: 'isomorphic' },
      {
        ...lib,
        sources: [
          { path: 'src/shared/types.ts', text: 'export type Id = string;' },
        ],
      }
    )
  ).toEqual([
    'src/shared/types.ts: src must be flat; split a vertical slice into its own package',
  ]);
});

test('Hono RPC contracts cross the client boundary through erased types only', () => {
  expect(
    categoryViolations(
      {
        name: '@libs/x-client',
        category: 'client',
        devDependencies: { '@libs/y-server': 'workspace:*' },
      },
      {
        ...lib,
        sources: [
          {
            path: 'src/api.ts',
            text: 'import type { AppRPC } from "@libs/y-server/routes";',
          },
        ],
      }
    )
  ).toEqual([]);
});

test('UI component slices keep stories and local styles beside a JSX entrypoint', () => {
  const manifest = { name: '@pkgs/ui-client-ts', category: 'client' };
  const sources = [
    {
      path: 'src/button/index.tsx',
      text: 'export function Button() { return <button />; }',
    },
    {
      path: 'src/button/button.stories.tsx',
      text: 'export const Disabled = {};',
    },
  ];
  expect(categoryViolations(manifest, { tier: 'pkgs', sources })).toEqual([]);
  expect(
    categoryViolations(manifest, {
      tier: 'pkgs',
      sources: [present(sources[1], 'sources[1]')],
    })
  ).toEqual([
    'src/button/button.stories.tsx: src must be flat; split a vertical slice into its own package',
  ]);
});

test('production imports stay inside the package or use a public module', () => {
  // regression: private-source-import-bypasses-package-boundaries
  const check = (text: string, path = 'src/index.ts') =>
    categoryViolations(
      { name: '@libs/auth-shared-ts', category: 'isomorphic' },
      { ...lib, sources: [{ path, text }] }
    );
  expect(
    check('export type { Db } from "../../db-server-ts/src/private"')
  ).toEqual([
    "src/index.ts: ../../db-server-ts/src/private leaves the package; import through the owning package's exports",
  ]);
  expect(
    check(
      'import "./sub/../local"; import type { Db } from "@libs/db-shared-ts/types"'
    )
  ).toEqual([]);
  expect(
    check(
      'const identity = <T>(x: T) => x; require("@libs/runtime-shared-ts/api")'
    )[0]
  ).toContain('imports @libs/runtime-shared-ts');
});

test('erased type exports and runtime loads follow their actual environments', () => {
  // regression: bare-node-import-evades-isomorphic-boundary
  const check = (text: string) =>
    categoryViolations(
      { name: '@libs/test-shared-ts', category: 'isomorphic' },
      { ...lib, sources: [{ path: 'src/index.ts', text }] }
    );
  expect(check('const fs = await import("fs/promises")')).toEqual([
    'src/index.ts loads fs/promises, which does not run everywhere',
  ]);
  expect(check('export { type FileHandle } from "node:fs/promises"')).toEqual(
    []
  );
  expect(
    check('export { type FileHandle, readFile } from "node:fs/promises"')
  ).toHaveLength(1);
});

test('client packages reject server-only modules and server packages reject client-only modules', () => {
  expect(
    categoryViolations(
      { name: '@libs/x-client-ts', category: 'client' },
      { ...lib, sources: [{ path: 'src/a.ts', text: 'import "node:fs";' }] }
    )
  ).toEqual(['src/a.ts: client source loads server-only node:fs']);
  expect(
    categoryViolations(
      { name: '@libs/x-client-ts', category: 'client' },
      {
        ...lib,
        sources: [
          { path: 'src/rpc.ts', text: 'import { hc } from "hono/client";' },
        ],
      }
    )
  ).toEqual([]);
  expect(
    categoryViolations(
      { name: '@libs/x-server-ts', category: 'server' },
      {
        ...lib,
        sources: [
          {
            path: 'src/view.ts',
            text: 'import { createSignal } from "solid-js";',
          },
        ],
      }
    )
  ).toEqual(['src/view.ts: server source loads client-only solid-js']);
  expect(
    categoryViolations(
      { name: '@libs/app-root-client-ts', category: 'client' },
      {
        ...lib,
        sources: [
          {
            path: 'src/bad.ts',
            text: 'import { x } from "@libs/sokoban-shared-ts/board";',
          },
        ],
      }
    )[0]
  ).toContain('imports @libs/sokoban-shared-ts');
});
