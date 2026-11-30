// @io-wall-ok — build-tool composition root
import { resolve } from 'node:path';
import { brandHtmlPlugin } from '@libs/product-brand-shared-ts/brand-html';
import { getConfig } from '@lingui/conf';
import { feedbackDevPlugin } from '@pkgs/feedback-server-ts/vite';
import { sqliteWebAssets } from '@pkgs/sql-client-sqlite-web-server-ts/sqlite-web-assets';
import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';
import { withDocumentPalette } from '@pkgs/ui-root-shared-ts/document-palette';
import { artifactProtection } from '@pkgs/vite-workspace-resolver-server-ts/artifact-protection';
import { inlineDocumentFragments } from '@pkgs/vite-workspace-resolver-server-ts/inline-document-fragments';
import { linguiMacro } from '@pkgs/vite-workspace-resolver-server-ts/lingui-macro';
import { openingChunks } from '@pkgs/vite-workspace-resolver-server-ts/opening-chunks';
import { preloadDynamicEntry } from '@pkgs/vite-workspace-resolver-server-ts/preload-dynamic-entry';
import { preloadFont } from '@pkgs/vite-workspace-resolver-server-ts/preload-font';
import {
  DEFAULT_WORKSPACE_SCOPES,
  workspaceExportsResolver,
} from '@pkgs/vite-workspace-resolver-server-ts/vite-workspace-resolver';
import { workspaceWatchOptions } from '@pkgs/vite-workspace-resolver-server-ts/workspace-watch';
import solid from '@solidjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { visualizer } from 'rollup-plugin-visualizer';
import { defineConfig, type PluginOption } from 'vite';

const clientDir = import.meta.dirname;
const repoRoot = resolve(clientDir, '../..');

/**
 * Lingui macro output is JSX-runtime specific; the Solid flavour lives in
 * `lingui.solid.config.ts` (same catalogs as the root config).
 */
const linguiConfig = getConfig({
  configPath: resolve(repoRoot, 'lingui.solid.config.ts'),
});

const DEV_PORT = 8081;

const canvasColor = JSON.stringify(COLOR_PALETTE.background);

/** The build's plugins, in order; `analyze` adds the bundle treemap. */
function productPlugins(analyze: boolean): PluginOption[] {
  const plugins: PluginOption[] = [
    // `index.html` spells `%BRAND_NAME%`; the identity fills it in.
    inlineDocumentFragments(
      {
        'browser-opening.html': resolve(
          repoRoot,
          'libs/app-root-client-ts/src/browser-opening.html'
        ),
        'browser-opening.css': resolve(
          repoRoot,
          'pkgs/ui-root-client-ts/src/browser-opening.css'
        ),
      },
      withDocumentPalette
    ),
    brandHtmlPlugin(),
    artifactProtection(),
    feedbackDevPlugin({ repoRoot }),
    workspaceExportsResolver({ repoRoot, scopes: DEFAULT_WORKSPACE_SCOPES }),
    // `root.ts` imports the application dynamically (startup error boundary);
    // the page still fetches both at once.
    preloadDynamicEntry('/src/main.tsx'),
    // The heading face paints the first screen's titles and keys.
    preloadFont(/fredoka-latin-wght-normal/),
    // What loads before the page is usable ships as two chunks; deferred
    // code keeps its own (README.md).
    openingChunks({ startup: '/src/root.ts', opening: '/src/main.tsx' }),
    sqliteWebAssets({
      repoRoot,
      sqlWorkersDir: resolve(clientDir, 'public/sql-workers'),
    }),
    tailwindcss(),
    // Keep `message` on descriptors so a missing catalog key renders English, not a hash.
    linguiMacro({ descriptorFields: 'all', linguiConfig }),
    solid(),
  ];
  if (analyze) {
    plugins.push(
      visualizer({
        filename: resolve(clientDir, 'dist/.stats.html'),
        gzipSize: true,
        brotliSize: false,
        template: 'treemap',
      }) as PluginOption
    );
  }
  return plugins;
}

export default defineConfig(({ mode }) => {
  const analyze = process.env['ANALYZE'] === '1';
  const plugins = productPlugins(analyze);
  return {
    root: clientDir,
    publicDir: resolve(clientDir, 'public'),
    envPrefix: ['VITE_'],
    plugins,
    define: {
      'import.meta.env.APP_CANVAS_COLOR': canvasColor,
      'import.meta.env.MODE': JSON.stringify(mode),
    },
    server: {
      port: DEV_PORT,
      strictPort: true,
      watch: workspaceWatchOptions(),
      warmup: {
        clientFiles: [
          './src/root.ts',
          './src/main.tsx',
          '../../pkgs/feedback-client-ts/src/wall.ts',
          '../../pkgs/tailwind-shared-ts/src/tailwind.css',
          '../../pkgs/ui-root-client-ts/src/hosts.css',
        ],
      },
    },
    preview: {
      port: DEV_PORT,
      strictPort: true,
    },
    worker: {
      format: 'es',
    },
    optimizeDeps: {
      exclude: ['@sqlite.org/sqlite-wasm', '@ui-sdk/core'],
    },
    build: {
      target: 'es2022',
      outDir: resolve(clientDir, 'dist'),
      emptyOutDir: true,
      manifest: true,
      sourcemap: false,
      cssCodeSplit: true,
      assetsInlineLimit: 0,
      // The opening ships as one chunk by design (README.md), so Vite's
      // raw-size warning is expected for it.
      chunkSizeWarningLimit: 2600,
    },
  };
});
