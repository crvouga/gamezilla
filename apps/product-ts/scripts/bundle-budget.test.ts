import { expect, test } from 'bun:test';
import {
  BUNDLE_BUDGETS,
  bundleBudgetViolations,
  openingDocumentPaths,
  staticChunkImports,
} from './bundle-budget';

const HTML = `<script type="module" src="/assets/index-a.js"></script>
<link rel="modulepreload" href="/assets/vendor-b.js">
<link rel="stylesheet" href="/assets/index-c.css">
<link rel="icon" href="/favicon.ico">`;

const WITHIN = [
  { path: 'assets/index-a.js', bytes: 250_000 },
  { path: 'assets/vendor-b.js', bytes: 100_000 },
  { path: 'assets/index-c.css', bytes: 110_000 },
  {
    path: 'assets/main-d.js',
    bytes: 1_100_000,
    imports: ['assets/vendor-b.js', 'assets/shared-g.js'],
  },
  { path: 'assets/shared-g.js', bytes: 400_000, imports: [] },
  { path: 'assets/lazy-e.js', bytes: 500_000 },
];

test('the opening set is exactly the scripts, stylesheets and fonts the first document names', () => {
  expect(openingDocumentPaths(HTML)).toEqual([
    'assets/index-a.js',
    'assets/vendor-b.js',
    'assets/index-c.css',
  ]);
});

test('a bundle inside every budget passes', () => {
  expect(bundleBudgetViolations(WITHIN, HTML)).toEqual([]);
});

test('growth of the opening document, the application chunk or a deferred chunk each names its budget and the overshoot', () => {
  const grown = WITHIN.map((file) =>
    file.path === 'assets/vendor-b.js' ? { ...file, bytes: 900_000 } : file
  );
  const [opening] = bundleBudgetViolations(grown, HTML);
  expect(opening).toContain('opening document');
  expect(opening).toContain('exceeds the 1100000 byte budget by 160000');

  const heavyMain = WITHIN.map((file) =>
    file.path === 'assets/main-d.js' ? { ...file, bytes: 1_600_000 } : file
  );
  expect(bundleBudgetViolations(heavyMain, HTML)[0]).toContain(
    'application chunk'
  );

  const heavyLazy = [...WITHIN, { path: 'assets/big-f.js', bytes: 700_000 }];
  expect(bundleBudgetViolations(heavyLazy, HTML)[0]).toContain(
    'single deferred chunk'
  );
});

test('every violation says what to do instead of raising the budget', () => {
  const [violation] = bundleBudgetViolations(
    [{ path: 'assets/index-a.js', bytes: 2_000_000 }],
    HTML
  );
  expect(violation).toContain('lazy-load');
  expect(BUNDLE_BUDGETS.every((budget) => budget.maxBytes > 0)).toBe(true);
});

test('static chunk imports are the ones a chunk needs before it runs, never its lazy ones', () => {
  expect(
    staticChunkImports(
      'import"./rolldown-runtime-a.js";import{t as e}from"./solid-b.js";const x=()=>import("./lazy-c.js");export{e}'
    )
  ).toEqual(['assets/rolldown-runtime-a.js', 'assets/solid-b.js']);
});

// regression: game-board-in-startup-chunk
test('a chunk the application chunk imports statically counts toward startup, a lazy one does not', () => {
  const heavyShared = WITHIN.map((file) =>
    file.path === 'assets/shared-g.js' ? { ...file, bytes: 1_800_000 } : file
  );
  const [violation] = bundleBudgetViolations(heavyShared, HTML);
  expect(violation).toContain('startup closure');
  expect(violation).toContain('exceeds the 2700000 byte budget by 300000');
  const lazyOnly = heavyShared.map((file) =>
    file.path === 'assets/main-d.js'
      ? { ...file, imports: ['assets/vendor-b.js'] }
      : file
  );
  expect(
    bundleBudgetViolations(lazyOnly, HTML).filter((text) =>
      text.includes('startup closure')
    )
  ).toEqual([]);
});
