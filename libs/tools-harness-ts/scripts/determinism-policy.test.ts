import { describe, expect, test } from 'bun:test';
import { importedWallCapabilities } from './determinism-imports';
import {
  determinismViolations,
  fileKind,
  type ImportedCapabilities,
  isCoreSource,
  type PolicyFile,
  parseMarker,
} from './determinism-policy';

function check(
  files: readonly PolicyFile[],
  options: {
    readonly category?: string;
    readonly wallModules?: Record<string, string>;
    readonly external?: Record<
      string,
      { readonly reads: readonly string[]; readonly reason: string }
    >;
    readonly imports?: (file: PolicyFile) => readonly ImportedCapabilities[];
  } = {}
): readonly string[] {
  return determinismViolations({
    category: options.category ?? 'server',
    wallModules: options.wallModules ?? {},
    externalDeclarations: options.external ?? {},
    files,
    importedCapabilities: options.imports ?? (() => []),
  });
}

describe('markers', () => {
  test('name the capabilities a file reads', () => {
    expect(parseMarker('// @io-wall-ok clock timers\ncode')).toEqual({
      line: 1,
      capabilities: ['clock', 'timers'],
      unknown: [],
    });
    expect(
      parseMarker('#!/usr/bin/env bun\n// @io-wall-ok network')?.line
    ).toBe(2);
    expect(parseMarker('const a = 1;')).toBeUndefined();
  });

  test('a bare or unknown marker is rejected', () => {
    expect(
      check([{ path: 'src/a.ts', text: '// @io-wall-ok\nexport {};' }])
    ).toEqual([expect.stringContaining('must name the capabilities')]);
    expect(
      check([{ path: 'src/a.ts', text: '// @io-wall-ok all\nexport {};' }])
    ).toEqual([expect.stringContaining('"all" is not a capability')]);
  });
});

describe('a file declares exactly what it reads', () => {
  const read = 'export const now = () => Date.now();';

  test('an undeclared read fails with the fix', () => {
    const [message] = check([{ path: 'src/a.ts', text: read }]);
    expect(message).toContain('src/a.ts:1: Date.now reads the clock');
    expect(message).toContain('// @io-wall-ok clock');
  });

  test('a declared read passes', () => {
    expect(
      check([{ path: 'src/a.ts', text: `// @io-wall-ok clock\n${read}` }])
    ).toEqual([]);
  });

  test('declaring a different capability does not cover the read', () => {
    expect(
      check([{ path: 'src/a.ts', text: `// @io-wall-ok timers\n${read}` }])
    ).toHaveLength(2);
  });

  test('a declaration the file does not use is stale', () => {
    expect(
      check([
        { path: 'src/a.ts', text: '// @io-wall-ok clock\nexport const a = 1;' },
      ])
    ).toEqual([expect.stringContaining('declares "clock" but reads nothing')]);
  });

  test('every capability is reported once per file', () => {
    const text = 'Date.now(); Date.now(); setTimeout(() => {}, 1);';
    expect(check([{ path: 'src/a.ts', text }])).toHaveLength(2);
  });
});

describe('a file that cannot carry its own declaration', () => {
  const reason = 'Admin-gated: changing the file needs a signed decision.';
  const read = '// @io-wall-ok\nexport const now = () => Date.now();';

  test('is declared in package.json and held to the same exactness', () => {
    const external = { 'src/a.ts': { reads: ['clock'], reason } };
    expect(check([{ path: 'src/a.ts', text: read }], { external })).toEqual([]);
    expect(
      check([{ path: 'src/a.ts', text: `${read}\nsetTimeout(f, 1);` }], {
        external,
      })
    ).toEqual([expect.stringContaining('setTimeout reads the timers')]);
    expect(
      check([{ path: 'src/a.ts', text: '// @io-wall-ok\nexport {};' }], {
        external,
      })
    ).toEqual([
      expect.stringContaining('declares "clock" but the file reads nothing'),
    ]);
  });

  test('a bare marker still fails without a listing', () => {
    expect(check([{ path: 'src/a.ts', text: read }])).toContainEqual(
      expect.stringContaining('must name the capabilities')
    );
  });

  test('a listing needs a real reason, known capabilities and a file', () => {
    expect(
      check([{ path: 'src/a.ts', text: read }], {
        external: {
          'src/a.ts': { reads: ['clock', 'all'], reason: 'short' },
          'src/gone.ts': { reads: ['clock'], reason },
        },
      })
    ).toEqual([
      expect.stringContaining('say why'),
      expect.stringContaining('"all" is not a capability'),
      expect.stringContaining('no such file'),
    ]);
  });

  test('declaring in both places is rejected', () => {
    expect(
      check([{ path: 'src/a.ts', text: `// @io-wall-ok clock\nDate.now();` }], {
        external: { 'src/a.ts': { reads: ['clock'], reason } },
      })
    ).toEqual([expect.stringContaining('declare it in one place')]);
  });

  test('a deterministic package may not use it', () => {
    expect(
      check([{ path: 'src/a.ts', text: read }], {
        category: 'isomorphic',
        external: { 'src/a.ts': { reads: ['clock'], reason } },
      })
    ).toContainEqual(expect.stringContaining('lists wall modules'));
  });
});

describe('tests run on virtual time', () => {
  test('a test may not read the wall clock, timers, randomness or network', () => {
    for (const text of [
      'Date.now()',
      'setTimeout(() => {}, 1)',
      'Math.random()',
      'fetch("x")',
    ])
      expect(check([{ path: 'tests/a.test.ts', text }])).toHaveLength(1);
  });

  test('a test may read files and the environment', () => {
    expect(
      check([
        {
          path: 'tests/a.test.ts',
          text: 'import fs from "node:fs"; fs.readFileSync(process.env.X ?? "")',
        },
      ])
    ).toEqual([]);
  });

  test('a contract test may touch the wall without declaring it', () => {
    expect(
      check([{ path: 'tests/a.contract.test.ts', text: 'Date.now()' }])
    ).toEqual([]);
  });

  test('a declaration in a test names only what tests are held to', () => {
    expect(
      check([
        {
          path: 'tests/a.test.ts',
          text: '// @io-wall-ok filesystem\nimport fs from "node:fs"; fs.readFileSync("x")',
        },
      ])
    ).toEqual([expect.stringContaining('declares "filesystem"')]);
  });

  test('kinds are told apart by path', () => {
    expect(fileKind('src/a.contract.test.ts')).toBe('contract');
    expect(fileKind('src/a.test.tsx')).toBe('test');
    expect(fileKind('tests/steps/a.ts')).toBe('test');
    expect(fileKind('src/a.stories.tsx')).toBe('test');
    expect(fileKind('scripts/a.ts')).toBe('production');
  });
});

describe('a deterministic (isomorphic) package', () => {
  const core = { category: 'isomorphic' } as const;

  test('may not declare a boundary the package.json does not list', () => {
    expect(
      check(
        [{ path: 'src/a.ts', text: '// @io-wall-ok clock\nDate.now();' }],
        core
      )
    ).toEqual([expect.stringContaining('may not read the wall here')]);
  });

  test('may list a wall module with a reason', () => {
    expect(
      check(
        [{ path: 'src/wall.ts', text: '// @io-wall-ok clock\nDate.now();' }],
        {
          ...core,
          wallModules: { 'src/wall.ts': 'The wall adapters the roots wire.' },
        }
      )
    ).toEqual([]);
  });

  test('a listing needs a real reason, an existing file and a declaration', () => {
    const files = [{ path: 'src/wall.ts', text: 'export const a = 1;' }];
    expect(
      check(files, { ...core, wallModules: { 'src/wall.ts': 'wall' } })
    ).toEqual([
      expect.stringContaining('say why'),
      expect.stringContaining('carries no "// @io-wall-ok"'),
    ]);
    expect(
      check(files, {
        ...core,
        wallModules: { 'src/gone.ts': 'Reads the wall for a reason.' },
      })
    ).toEqual([expect.stringContaining('no such file')]);
  });

  test('only isomorphic packages list wall modules', () => {
    expect(
      check([{ path: 'src/wall.ts', text: 'export {};' }], {
        wallModules: { 'src/wall.ts': 'Reads the wall for a reason.' },
      })
    ).toEqual([expect.stringContaining('only isomorphic packages')]);
  });
});

describe('an isomorphic package imports and enters only what it declares', () => {
  const core = { category: 'isomorphic' } as const;

  test('may not import a listed wall module without being one', () => {
    const imports = () => [
      {
        specifier: '@pkgs/clock-shared-ts/wall',
        capabilities: ['clock' as const],
      },
    ];
    const [message] = check(
      [{ path: 'src/a.ts', text: 'import "@pkgs/clock-shared-ts/wall";' }],
      { ...core, imports }
    );
    expect(message).toContain('importing @pkgs/clock-shared-ts/wall');
    expect(message).toContain('reads the clock capability');
  });

  test('scripts are entry points and declare like any other package', () => {
    expect(isCoreSource('isomorphic', 'scripts/a.ts')).toBe(false);
    expect(isCoreSource('isomorphic', 'src/a.ts')).toBe(true);
    expect(isCoreSource('server', 'src/a.ts')).toBe(false);
    expect(
      check(
        [
          {
            path: 'scripts/a.ts',
            text: '// @io-wall-ok process\nprocess.exit(1);',
          },
        ],
        core
      )
    ).toEqual([]);
  });
});

describe('importing a wall module is itself a read', () => {
  const workspace = new Map([
    [
      '@pkgs/clock-shared-ts',
      {
        dir: 'pkgs/clock-shared-ts',
        exports: { './*': ['./src/*.ts'] },
        wallModules: { 'src/wall.ts': 'The wall adapters the roots wire.' },
      },
    ],
  ]);
  const files = new Map([
    ['pkgs/clock-shared-ts/src/wall.ts', '// @io-wall-ok clock timers\n'],
    ['pkgs/clock-shared-ts/src/types.ts', '// @io-wall-ok clock\n'],
    ['pkgs/app-shared-ts/src/local.ts', '// @io-wall-ok build\n'],
  ]);
  const imports = importedWallCapabilities({
    pkgDir: 'pkgs/app-shared-ts',
    workspace,
    read: (path) => files.get(path),
  });

  test('through a workspace export', () => {
    expect(
      imports({
        path: 'src/a.ts',
        text: 'import { wallClock } from "@pkgs/clock-shared-ts/wall";',
      })
    ).toEqual([
      {
        specifier: '@pkgs/clock-shared-ts/wall',
        capabilities: ['clock', 'timers'],
      },
    ]);
  });

  test('a type-only import reads nothing', () => {
    expect(
      imports({
        path: 'src/a.ts',
        text: 'import type { Clock } from "@pkgs/clock-shared-ts/wall";',
      })
    ).toEqual([]);
  });

  test('an unlisted marked module does not propagate', () => {
    expect(
      imports({
        path: 'src/a.ts',
        text: 'import { x } from "@pkgs/clock-shared-ts/types";',
      })
    ).toEqual([]);
  });

  test('build flags and singletons do not propagate', () => {
    expect(
      imports({ path: 'src/a.ts', text: 'import { x } from "./local";' })
    ).toEqual([]);
  });
});
