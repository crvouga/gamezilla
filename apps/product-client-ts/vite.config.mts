// @io-wall-ok environment
import { resolve } from 'node:path';
import { brandHtmlPlugin } from '@libs/product-brand-shared-ts/brand-html';
import { getConfig } from '@lingui/conf';
import { feedbackDevPlugin } from '@pkgs/feedback-server-ts/vite';
import { sqliteWebAssets } from '@pkgs/sql-client-sqlite-web-server-ts/sqlite-web-assets';
import { COLOR_PALETTE } from '@pkgs/ui-root-shared-ts/color-palette';
import {
  documentThemeBootScript,
  withDocumentPalette,
} from '@pkgs/ui-root-shared-ts/document-palette';
import { artifactProtection } from '@pkgs/vite-workspace-resolver-server-ts/artifact-protection';
import { devFastReload } from '@pkgs/vite-workspace-resolver-server-ts/dev-fast-reload';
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

const linguiConfig = getConfig({
  configPath: resolve(repoRoot, 'lingui.solid.config.ts'),
});

const DEV_PORT = 8081;

const canvasColor = JSON.stringify(COLOR_PALETTE.background);

function productPlugins(analyze: boolean): PluginOption[] {
  const plugins: PluginOption[] = [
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
      withDocumentPalette,
      { bootScript: documentThemeBootScript() }
    ),
    brandHtmlPlugin(),
    artifactProtection(),
    feedbackDevPlugin({ repoRoot }),
    devFastReload({ preloadEntry: '/src/main.tsx' }),
    workspaceExportsResolver({ repoRoot, scopes: DEFAULT_WORKSPACE_SCOPES }),
    preloadDynamicEntry('/src/main.tsx'),
    preloadFont(/fredoka-latin-wght-normal/),
    openingChunks({ startup: '/src/root.ts', opening: '/src/main.tsx' }),
    sqliteWebAssets({
      repoRoot,
      sqlWorkersDir: resolve(clientDir, 'public/sql-workers'),
    }),
    tailwindcss(),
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
      })
    );
  }
  return plugins;
}

function productServer() {
  return {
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
        '../../libs/runtime-shared-ts/src/app-subs.ts',
        '../../libs/spaces-client-ts/src/spaces-screen.tsx',
      ],
    },
  };
}

function productOptimizeDeps() {
  return {
    entries: [
      'index.html',
      'src/root.ts',
      'src/main.tsx',
      resolve(repoRoot, 'libs/runtime-shared-ts/src/app-subs.ts'),
      resolve(repoRoot, 'libs/runtime-client-ts/src/app-sub-clients.ts'),
      resolve(
        repoRoot,
        'libs/app-root-client-ts/src/boot-browser-observability.ts'
      ),
      resolve(repoRoot, 'libs/spaces-client-ts/src/spaces-screen.tsx'),
    ],
    exclude: ['@sqlite.org/sqlite-wasm', '@ui-sdk/core'],
  };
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
    server: productServer(),
    preview: {
      port: DEV_PORT,
      strictPort: true,
    },
    resolve: {
      dedupe: ['solid-js', '@solidjs/web', '@lingui/core'],
    },
    worker: {
      format: 'es',
    },
    optimizeDeps: productOptimizeDeps(),
    build: {
      target: 'es2022',
      outDir: resolve(clientDir, 'dist'),
      emptyOutDir: true,
      manifest: true,
      sourcemap: false,
      cssCodeSplit: true,
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 2600,
    },
  };
});
