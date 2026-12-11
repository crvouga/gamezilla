import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import {
  documentThemeBootScript,
  withDocumentPalette,
} from '@pkgs/ui-root-shared-ts/document-palette';
import { inlineDocumentFragments } from '@pkgs/vite-workspace-resolver-server-ts/inline-document-fragments';

const repoRoot = join(import.meta.dirname, '../../..');

function source(path: string): string {
  return readFileSync(join(repoRoot, path), 'utf8');
}

function declaresAppearanceBeforeStartup(): void {
  for (const app of ['product-client-ts', 'product-ts', 'harness-ts']) {
    const html = source(`apps/${app}/index.html`);
    expect(html).toContain('<meta name="color-scheme" content="dark light"');
    expect(html).not.toMatch(
      /prefers-color-scheme|ui\.prefs\/color-scheme|data-theme/
    );
  }
}

function paintsImmediatelyWhileVitePrepares(): void {
  const opening = inlineDocumentFragments(
    {
      'browser-opening.css': join(
        repoRoot,
        'pkgs/ui-root-client-ts/src/browser-opening.css'
      ),
      'browser-opening.html': join(
        repoRoot,
        'libs/app-root-client-ts/src/browser-opening.html'
      ),
    },
    withDocumentPalette,
    { bootScript: documentThemeBootScript() }
  );
  for (const app of ['product-client-ts', 'product-ts']) {
    const html = opening.transformIndexHtml.handler(
      source(`apps/${app}/index.html`)
    );
    expect(html).toContain('data-startup-shell');
    expect(html).toContain('startup-shell-name');
    expect(html).not.toContain('startup-shell-caption');
    expect(html).toContain('--ui-color-background:var(--ui-color-bg)');
    expect(html).toContain(`--ui-color-bg:${COLOR_PALETTES.dark.background}`);
    expect(html).toContain(`--ui-color-bg:${COLOR_PALETTES.light.background}`);
    expect(html).toContain(':root[data-theme="light"]');
    expect(html).toContain('<script>');
    expect(html).toContain('1000ms steps(8, end) infinite');
  }
}

function keepsHarnessAndLucideBarrelOffBootGraph(): void {
  const main = source('apps/product-ts/src/main.tsx');
  const icons = source('pkgs/ui-root-client-ts/src/icons.ts');

  expect(main).not.toMatch(/['"][^'"\n]*harness[^'"\n]*['"]/);
  expect(icons).not.toMatch(/from ['"]lucide['"]/);
}

function keepsAllDialectAndIncubatingBarrelsOffBootPath(): void {
  const classify = source('pkgs/sync-engine-shared-ts/src/classify.ts');
  const attributes = source(
    'pkgs/observability-root-shared-ts/src/attributes.ts'
  );

  expect(classify).toContain("from 'node-sql-parser/build/postgresql'");
  expect(classify).not.toMatch(/from ['"]node-sql-parser['"]/);
  expect(attributes).not.toContain('semantic-conventions/incubating');
}

function usesBrowserBufferPackage(): void {
  const polyfill = source('pkgs/polyfill-shared-ts/src/buffer.ts');

  expect(polyfill).toContain("from 'buffer/index.js'");
  expect(polyfill).not.toMatch(/from ['"]buffer['"]/);
}

function prewarmsExpensiveFirstLoadTransforms(): void {
  for (const app of ['product-client-ts', 'product-ts']) {
    const config = source(`apps/${app}/vite.config.mts`);
    expect(config).toContain('warmup:');
    expect(config).toContain(
      "'../../pkgs/tailwind-shared-ts/src/tailwind.css'"
    );
    expect(config).toContain("'../../pkgs/ui-root-client-ts/src/hosts.css'");
  }
}

function usesWorkspaceWatcherPolicy(): void {
  for (const app of ['product-client-ts', 'product-ts']) {
    const config = source(`apps/${app}/vite.config.mts`);
    expect(config).toContain('watch: workspaceWatchOptions()');
  }
  expect(source('apps/product-ts/vite.config.mts')).toContain(
    'hmr: false, watch: null'
  );
}

describe('development client startup', () => {
  // regression: boot-theme-flash
  test(
    'keeps theme boot logic encapsulated in the design system while supporting light and dark before first paint',
    declaresAppearanceBeforeStartup
  );
  // regression: dev-cold-load-white-screen
  test(
    'paints immediately while Vite prepares the client graph',
    paintsImmediatelyWhileVitePrepares
  );

  test(
    'keeps the harness and the Lucide barrel off the app boot graph',
    keepsHarnessAndLucideBarrelOffBootGraph
  );

  test('uses a build-time flag for the test mutation hook', () => {
    const hook = source('libs/app-root-shared-ts/src/test-mutations.ts');
    expect(hook).toContain("import.meta.env.VITE_TEST_HOOKS !== '1'");
  });

  test(
    'keeps all-dialect and incubating barrels off the boot path',
    keepsAllDialectAndIncubatingBarrelsOffBootPath
  );

  // regression: browser-buffer-builtin-externalized
  test(
    "uses the browser Buffer package instead of Vite's Node stub",
    usesBrowserBufferPackage
  );

  test(
    'prewarms the expensive first-load transforms',
    prewarmsExpensiveFirstLoadTransforms
  );

  test(
    'both web hosts use the workspace watcher policy',
    usesWorkspaceWatcherPolicy
  );
});
