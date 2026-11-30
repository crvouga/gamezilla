import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  collectStaticSpecifiers,
  criticalPathViolations,
  isDeniedResolvedPath,
  isDeniedSpecifier,
  loadPathAliases,
  resolveImport,
  walkCriticalPath,
} from './client-critical-path-imports';

const REPO_ROOT = resolve(import.meta.dirname, '../../..');

describe('client-critical-path-imports', () => {
  test('collectStaticSpecifiers skips type-only and dynamic imports', () => {
    const specs = collectStaticSpecifiers(`
      import type { Foo } from '@libs/chess/public/x';
      import { bar } from './bar';
      export { baz } from '../baz';
      import './side';
      const x = import('./lazy');
      void lazy(() => import('@libs/chess/root/y'));
    `);
    expect(specs.sort()).toEqual(['./bar', './side', '../baz'].sort());
  });

  test('keeps every avatar style out of the opening', () => {
    expect(isDeniedSpecifier('@dicebear/collection')).toBe(true);
    expect(isDeniedSpecifier('@dicebear/collection/async')).toBe(false);
    expect(isDeniedSpecifier('@dicebear/core')).toBe(false);
  });

  // regression: flat-package-critical-path-boundaries
  test('allows eager product imports while excluding harness modules', () => {
    expect(isDeniedSpecifier('@libs/chess-puzzle-client-ts/x')).toBe(false);
    expect(isDeniedSpecifier('@libs/games-client-ts/game-plugins.client')).toBe(
      false
    );
    expect(
      isDeniedSpecifier(
        '@pkgs/harness-console-client-ts/product-harness-screen'
      )
    ).toBe(true);
    expect(isDeniedSpecifier('@sqlite.org/sqlite-wasm')).toBe(false);
    expect(isDeniedSpecifier('@libs/spaces-client-ts/x')).toBe(false);
  });

  test('allows eager chess and SQLite paths', () => {
    expect(
      isDeniedResolvedPath('/repo/libs/game-session-client-ts/src/board.tsx')
    ).toBe(false);
    expect(
      isDeniedResolvedPath(
        '/repo/apps/product-client-ts/public/sql-workers/sqlite3.wasm'
      )
    ).toBe(false);
    expect(
      isDeniedResolvedPath('/repo/apps/product-client-ts/src/main.tsx')
    ).toBe(false);
  });

  test('resolveImport maps workspace aliases and relatives', () => {
    const root = mkdtempSync(join(tmpdir(), 'crit-path-'));
    const src = join(root, 'apps/product-client-ts/src');
    mkdirSync(src, { recursive: true });
    const entry = join(src, 'main.tsx');
    const child = join(src, 'child.ts');
    writeFileSync(entry, '');
    writeFileSync(child, '');
    const libDir = join(root, 'libs/spaces-client-ts/src');
    mkdirSync(libDir, { recursive: true });
    const libFile = join(libDir, 'spaces-screen.tsx');
    writeFileSync(libFile, '');

    const aliases = [
      {
        pattern: '@libs/spaces-client-ts/*',
        targets: ['libs/spaces-client-ts/src/*'],
      },
    ];
    expect(
      resolveImport({
        specifier: './child',
        fromFile: entry,
        repoRoot: root,
        aliases,
      })
    ).toBe(child);
    expect(
      resolveImport({
        specifier: '@libs/spaces-client-ts/spaces-screen',
        fromFile: entry,
        repoRoot: root,
        aliases,
      })
    ).toBe(libFile);
  });

  // regression: feedback-opfs-client-path
  test('the client resolves feedback evidence storage', () => {
    const aliases = loadPathAliases(
      join(REPO_ROOT, 'apps/product-client-ts/tsconfig.json')
    );
    const target = aliases
      .find((alias) => alias.pattern === '@pkgs/object-store-opfs-shared-ts/*')
      ?.targets[0]?.replace('*', 'impl-cache-api');
    expect(resolve(REPO_ROOT, 'apps/product-client-ts', `${target}.ts`)).toBe(
      join(REPO_ROOT, 'pkgs/object-store-opfs-shared-ts/src/impl-cache-api.ts')
    );
  });

  test('keeps the puzzle-pack catalogs and seed lists out of every client graph', () => {
    for (const denied of [
      '@libs/sokoban-shared-ts/sokoban-seed-packs',
      './numberlink-seed-packs',
      '@libs/games-shared-ts/game-puzzle-packs',
      '@libs/sokoban-shared-ts/sokoban-catalog',
      './numberlink-catalog',
      '@libs/numberlink-shared-ts/numberlink-catalog.ts',
      './catalog/boxoban.json',
      './numberlink-catalog.json',
      './numberlink-tsunagi-catalog.json',
    ])
      expect({ denied, is: isDeniedSpecifier(denied) }).toEqual({
        denied,
        is: true,
      });
  });

  test('allows the inline starter pack a lesson teaches from', () => {
    for (const allowed of [
      '@libs/sokoban-shared-ts/sokoban-starter-pack',
      '@libs/numberlink-shared-ts/numberlink-catalog-puzzle',
      '@libs/sokoban-shared-ts/sokoban-puzzle-content',
      '@libs/game-puzzle-shared-ts/content-queries',
      './catalog/warehouse-notes',
    ])
      expect({ allowed, is: isDeniedSpecifier(allowed) }).toEqual({
        allowed,
        is: false,
      });
  });

  test('walkCriticalPath reports a catalog reached through any module of the opening', () => {
    const root = mkdtempSync(join(tmpdir(), 'crit-catalog-'));
    const src = join(root, 'apps/product-client-ts/src');
    mkdirSync(src, { recursive: true });
    writeFileSync(
      join(src, 'main.tsx'),
      `import { lesson } from './lesson';\nimport { packs } from './packs';\n`
    );
    writeFileSync(
      join(src, 'lesson.ts'),
      `import { starter } from './sokoban-starter-pack';\nexport const lesson = starter;\n`
    );
    writeFileSync(
      join(src, 'packs.ts'),
      `import boxoban from './catalog/boxoban.json';\nimport { all } from './sokoban-seed-packs';\nexport const packs = [boxoban, all];\n`
    );
    const { violations } = walkCriticalPath({
      entryAbs: join(src, 'main.tsx'),
      repoRoot: root,
      aliases: [],
    });
    expect(violations.map((v) => v.specifier).sort()).toEqual([
      './catalog/boxoban.json',
      './sokoban-seed-packs',
    ]);
  });

  test('walkCriticalPath reports denylist static imports', () => {
    const root = mkdtempSync(join(tmpdir(), 'crit-walk-'));
    const src = join(root, 'apps/product-client-ts/src/shell');
    mkdirSync(src, { recursive: true });
    const entry = join(root, 'apps/product-client-ts/src/main.tsx');
    const shell = join(src, 'app.tsx');
    writeFileSync(entry, `import { App } from './shell/app';\n`);
    writeFileSync(
      shell,
      `import { ProductHarnessScreen } from '@pkgs/harness-console-client-ts/product-harness-screen';\n`
    );
    const { violations } = walkCriticalPath({
      entryAbs: entry,
      repoRoot: root,
      aliases: [],
    });
    expect(violations.length).toBeGreaterThan(0);
    expect(
      violations.some((v) => v.specifier.includes('harness-console'))
    ).toBe(true);
  });
});

/**
 * Walks the real client import graph from disk: ~3 s idle, and several times
 * that under a loaded `bun verify`, past Bun's default 5 s. The timeout is ten
 * times the idle cost so load cannot flip the verdict.
 */
const CRITICAL_PATH_WALK_TIMEOUT_MS = 30_000;

// regression: checkpoint-inline-type-import-critical-path
// Failing input: postgresRowValues returned readonly import('./types').SqlDumpValue[].
test(
  // regression: puzzle-catalogue-load-outside-prefetch
  'the opening defers code only through declared deferrals and excludes the harness',
  () => {
    const found = criticalPathViolations().map(
      (v) => `${v.fromRel} → ${v.specifier} (${v.reason})`
    );
    expect(found).toEqual([]);
  },
  CRITICAL_PATH_WALK_TIMEOUT_MS
);
