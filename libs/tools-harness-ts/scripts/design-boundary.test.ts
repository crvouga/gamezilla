import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  boundaryHits,
  boundaryViolations,
  isAestheticSource,
  isDesignOwner,
  STANDALONE_SURFACES,
  standaloneReason,
  viewTransitionApiViolations,
} from './design-boundary';

const ROOT = join(import.meta.dir, '..', '..', '..');

function trackedFiles(): string[] {
  return Bun.spawnSync(['git', 'ls-files'], { cwd: ROOT })
    .stdout.toString()
    .split('\n')
    .filter(
      (path) =>
        path !== '' && isAestheticSource(path) && existsSync(join(ROOT, path))
    );
}

const FILES = trackedFiles().map((path) => ({
  path,
  text: readFileSync(join(ROOT, path), 'utf8'),
}));

function excusesSomeFile(
  surface: (typeof STANDALONE_SURFACES)[number]
): boolean {
  return FILES.some(
    (file) =>
      surface.path.test(file.path) &&
      boundaryHits(file.path, file.text).length > 0
  );
}

describe('the design system owns every aesthetic', () => {
  test('no file outside it writes a raw color, font face or shadow', () => {
    expect(boundaryViolations(FILES)).toEqual([]);
  });

  test('every standalone surface still has something to be excused for', () => {
    const unused = STANDALONE_SURFACES.filter(
      (surface) => !excusesSomeFile(surface)
    ).map((surface) => surface.path.source);
    expect(unused).toEqual([]);
  });

  test('the design-system packages are never excused', () => {
    for (const file of FILES.filter((f) => isDesignOwner(f.path))) {
      expect(standaloneReason(file.path), file.path).toBeUndefined();
    }
  });

  test('app views update without startViewTransition', () => {
    expect(viewTransitionApiViolations(FILES)).toEqual([]);
  });
});

describe('what the guard refuses', () => {
  const hits = (path: string, text: string) =>
    boundaryViolations([{ path, text }]);

  test('a new feature file with a hex color, rgb color, face or shadow', () => {
    expect(
      hits('libs/x-client-ts/src/a.tsx', "const c = '#ff0000';")
    ).toHaveLength(1);
    expect(
      hits('libs/x-shared-ts/src/a.ts', 'const c = `rgb(1 2 3)`;')
    ).toHaveLength(1);
    expect(
      hits('libs/x-client-ts/src/a.css', 'a { font-family: Arial; }')
    ).toHaveLength(1);
    expect(
      hits('libs/x-client-ts/src/a.css', 'a { box-shadow: 0 1px 2px #000000; }')
    ).toHaveLength(2);
    expect(
      hits(
        'libs/x-client-ts/src/a.tsx',
        'document.documentElement.getAttribute("data-theme")'
      )
    ).toHaveLength(1);
    expect(
      hits(
        'apps/product-client-ts/index.html',
        'matchMedia("(prefers-color-scheme: light)")'
      )
    ).toHaveLength(1);
    expect(
      hits('libs/x-client-ts/src/a.ts', 'const k = "ui.prefs/color-scheme";')
    ).toHaveLength(1);
  });

  test('token references, rings and the design system itself pass', () => {
    expect(
      hits(
        'libs/x-client-ts/src/a.css',
        'a { color: var(--ui-color-text); box-shadow: var(--ui-elev-card); }'
      )
    ).toEqual([]);
    expect(
      hits(
        'libs/x-client-ts/src/a.css',
        'a { box-shadow: inset 0 0 0 var(--ui-ring-edge) var(--ui-color-border); }'
      )
    ).toEqual([]);
    expect(
      hits('pkgs/ui-root-client-ts/src/a.css', 'a { color: #ff0000; }')
    ).toEqual([]);
  });

  test('tests and documentation are not source', () => {
    expect(hits('libs/x-client-ts/tests/a.test.ts', "'#ff0000'")).toEqual([]);
    expect(hits('docs/a.md', '#ff0000')).toEqual([]);
  });
});

describe('view-transition ownership', () => {
  test('direct startViewTransition and view-transition CSS outside their owners are refused', () => {
    expect(
      boundaryViolations([
        {
          path: 'libs/x-client-ts/src/a.css',
          text: '.screen { view-transition-name: custom-screen; }',
        },
      ])
    ).toHaveLength(1);
    expect(
      viewTransitionApiViolations([
        {
          path: 'libs/x-client-ts/src/a.tsx',
          text: 'document.startViewTransition(() => {});',
        },
      ])
    ).toHaveLength(1);
    expect(
      viewTransitionApiViolations([
        {
          path: 'pkgs/ui-root-client-ts/src/view-transition.ts',
          text: 'doc.startViewTransition(() => {});',
        },
      ])
    ).toHaveLength(1);
  });
});
