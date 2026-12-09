import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  BUNDLE_BUDGETS,
  bundleBudgetViolations,
  chunkImportCycles,
  dynamicChunkPreloads,
  openingDocumentPaths,
  startupCodeBudgetBytes,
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

test('startup code counts the opening document, boot chunks, and their preloaded CSS against the 2 MB SLO', () => {
  const preloads = dynamicChunkPreloads(
    'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/main-d.js","assets/main-d.css","assets/unused.css","assets/lazy-z.js"])))=>i.map(i=>d[i]);const raw=()=>import(`./bare-a.js`),load=()=>p(()=>import(`./main-d.js`).then(e=>e.t),__vite__mapDeps([0,1])),lazy=()=>p(async()=>{let{x:e}=await import(`./lazy-z.js`);return{default:e}},__vite__mapDeps([3,2]));'
  );
  expect(preloads).toEqual({
    'assets/main-d.js': ['assets/main-d.js', 'assets/main-d.css'],
    'assets/lazy-z.js': ['assets/lazy-z.js', 'assets/unused.css'],
  });
  const files = [
    { path: 'assets/index-a.js', bytes: 250_000, preloads },
    { path: 'assets/vendor-b.js', bytes: 100_000 },
    { path: 'assets/index-c.css', bytes: 110_000 },
    {
      path: 'assets/main-d.js',
      bytes: 1_100_000,
      imports: ['assets/vendor-b.js'],
    },
    { path: 'assets/main-d.css', bytes: 200_000 },
    {
      path: 'assets/app-subs-boot-y.js',
      bytes: 50_000,
      imports: ['assets/vendor-b.js'],
    },
    {
      path: 'assets/app-subs-mutations-z.js',
      bytes: 400_000,
    },
    {
      path: 'assets/create-local-sync-engine-x.js',
      bytes: 250_000,
      imports: ['assets/vendor-b.js'],
    },
    { path: 'assets/unused.css', bytes: 900_000 },
  ];
  expect(startupCodeBudgetBytes(files, HTML)).toBe(2_060_000);
  const violations = bundleBudgetViolations(files, HTML);
  expect(violations.some((v) => v.includes('startup code'))).toBe(true);
  expect(
    violations.some((v) =>
      v.includes('exceeds the 2000000 byte budget by 60000')
    )
  ).toBe(true);
});

test('startup shell modules defer non-opening modals, banners and command palette commands', () => {
  const repoRoot = resolve(import.meta.dirname, '../../..');
  const checks: readonly {
    readonly file: string;
    readonly forbiddenStaticImport: RegExp;
  }[] = [
    {
      file: 'libs/spaces-client-ts/src/hosting-invite.tsx',
      forbiddenStaticImport:
        /from ['"]@libs\/permissions-client-ts\/denial-modal['"]/,
    },
    {
      file: 'pkgs/ui-root-client-ts/src/app-router/index.tsx',
      forbiddenStaticImport:
        /from ['"]\.\.\/pending-navigation-provider\/index['"]/,
    },
    {
      file: 'libs/app-root-client-ts/src/app-ui-portals.tsx',
      forbiddenStaticImport:
        /from ['"]@pkgs\/ui-root-client-ts\/pending-navigation-provider['"]/,
    },
    {
      file: 'pkgs/ui-root-client-ts/src/app-frame/index.tsx',
      forbiddenStaticImport: /from ['"]\.\.\/dismissible-top-banner\/index['"]/,
    },
    {
      file: 'libs/app-root-client-ts/src/app-update-required.tsx',
      forbiddenStaticImport: /from ['"]\.\/app-update-required-view['"]/,
    },
    {
      file: 'libs/app-root-client-ts/src/sync-engine-ready-tree.tsx',
      forbiddenStaticImport:
        /from ['"]@libs\/auth-client-ts\/signed-out-notice-banner['"]/,
    },
    {
      file: 'libs/app-root-client-ts/src/app-ui-provider.tsx',
      forbiddenStaticImport: /from ['"]\.\/app-commands['"]/,
    },
    {
      file: 'libs/profile-client-ts/src/public-profile-dicebear-avatar.tsx',
      forbiddenStaticImport:
        /from ['"]@libs\/profile-shared-ts\/profile-dicebear['"]/,
    },
    {
      file: 'libs/spaces-client-ts/src/space-screen-chrome.tsx',
      forbiddenStaticImport:
        /from ['"]@libs\/profile-shared-ts\/profile-dicebear['"]/,
    },
  ];
  for (const check of checks) {
    const source = readFileSync(resolve(repoRoot, check.file), 'utf8');
    expect(source, `${check.file} must defer non-opening surface`).not.toMatch(
      check.forbiddenStaticImport
    );
  }
});

test('chunkImportCycles accepts acyclic graphs and detects 2-node and 3-node static import cycles', () => {
  expect(chunkImportCycles(WITHIN)).toEqual([]);

  const twoCycle = chunkImportCycles([
    { path: 'assets/a.js', bytes: 100, imports: ['assets/b.js'] },
    { path: 'assets/b.js', bytes: 100, imports: ['assets/a.js'] },
  ]);
  expect(twoCycle).toEqual([
    'Circular static chunk import: assets/a.js -> assets/b.js -> assets/a.js',
  ]);

  const threeCycle = chunkImportCycles([
    { path: 'assets/entry.js', bytes: 100, imports: ['assets/x.js'] },
    { path: 'assets/x.js', bytes: 100, imports: ['assets/y.js'] },
    { path: 'assets/y.js', bytes: 100, imports: ['assets/z.js'] },
    { path: 'assets/z.js', bytes: 100, imports: ['assets/x.js'] },
  ]);
  expect(threeCycle).toEqual([
    'Circular static chunk import: assets/x.js -> assets/y.js -> assets/z.js -> assets/x.js',
  ]);
});
