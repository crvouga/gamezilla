import { describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  collectDynamicImports,
  collectStaticSpecifiers,
  scanUndeclaredDynamicImports,
} from './client-critical-path-imports';
import {
  bannedIndexHtmlScripts,
  collectExternalScriptSrcs,
} from './verify-index-html-scripts';

describe('critical-path dynamic imports', () => {
  test('collectStaticSpecifiers still skips nested import()', () => {
    const specs = collectStaticSpecifiers(`
      import { bar } from './bar';
      const x = import('./lazy');
    `);
    expect(specs).toEqual(['./bar']);
  });

  test('collectDynamicImports marks top-level vs nested import()', () => {
    const hits = collectDynamicImports(`
import './side';
void import('./top');
export function load() {
  return import('@libs/games/game-plugins.client');
}
const deferred = () => import('./lazy');
type X = typeof import('./types');
function f(): import('./types').Foo { return null as never; }
`);
    expect(hits.some((h) => h.specifier === './top' && h.topLevel)).toBe(true);
    expect(
      hits.some(
        (h) => h.specifier === '@libs/games/game-plugins.client' && !h.topLevel
      )
    ).toBe(true);
    expect(hits.some((h) => h.specifier === './lazy' && !h.topLevel)).toBe(
      true
    );
    expect(hits.some((h) => h.specifier === './types')).toBe(false);
  });

  test('only an import() that is a deferral loader is declared', () => {
    const hits = collectDynamicImports(`
const Space = deferredComponent(() => import('./space'));
const Menu = deferredComponent(
  () => import('./game-menu'),
  'GameMenu'
);
const words = deferredModule(async () => import('./words'));
const typed = deferredModule<Words>(() => import('./typed'));
const chained = deferredModule(() => import('./chained').then((m) => m.x));
const bare = () => import('./bare');
const wrapped = deferredModule(() => load(import('./wrapped')));
const solid = lazy(() => import('./solid-lazy'));
`);
    const declared = (specifier: string) =>
      hits.find((h) => h.specifier === specifier)?.declared;
    expect(declared('./space')).toBe(true);
    expect(declared('./game-menu')).toBe(true);
    expect(declared('./words')).toBe(true);
    expect(declared('./typed')).toBe(true);
    expect(declared('./chained')).toBe(true);
    expect(declared('./bare')).toBe(false);
    expect(declared('./wrapped')).toBe(false);
    expect(declared('./solid-lazy')).toBe(false);
  });
});

test('a named loader passed to a deferral is declared', () => {
  const hits = collectDynamicImports(`
const loadNamed = () => import('./named');
const named = deferredComponent(loadNamed, 'Named');
const loadAsync = async () => import('./named-async');
const namedAsync = deferredModule(loadAsync);
const bare = () => import('./bare');
`);
  const declared = (specifier: string) =>
    hits.find((h) => h.specifier === specifier)?.declared;
  expect(declared('./named')).toBe(true);
  expect(declared('./named-async')).toBe(true);
  expect(declared('./bare')).toBe(false);
});

describe('critical-path undeclared imports', () => {
  test('an undeclared import() on the opening path is a violation', () => {
    const root = mkdtempSync(join(tmpdir(), 'crit-deferred-'));
    const declared = join(root, 'declared.ts');
    const bare = join(root, 'bare.ts');
    writeFileSync(
      declared,
      "export const X = deferredComponent(() => import('./x'), 'X');\n"
    );
    writeFileSync(bare, "export const load = () => import('./y');\n");
    const violations = scanUndeclaredDynamicImports({
      files: [declared, bare],
      repoRoot: root,
    });
    expect(violations.map((v) => v.specifier)).toEqual(['./y']);
    expect(violations[0]?.fromRel).toBe('bare.ts:1');
  });
});

describe('index-html scripts', () => {
  test('collectExternalScriptSrcs ignores module entry', () => {
    const html = `<script type="module" src="/src/main.tsx"></script>
<script src="https://evil.example/x.js"></script>`;
    expect(collectExternalScriptSrcs(html)).toEqual([
      'https://evil.example/x.js',
    ]);
  });
});

test('index.html loads no third-party script outside the allowlist', () => {
  expect(bannedIndexHtmlScripts()).toEqual([]);
});
