// @io-wall-ok environment
import { writeFileSync } from 'node:fs';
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
import {
  DEFAULT_WORKSPACE_SCOPES,
  workspaceExportsResolver,
} from '@pkgs/vite-workspace-resolver-server-ts/vite-workspace-resolver';
import { workspaceWatchOptions } from '@pkgs/vite-workspace-resolver-server-ts/workspace-watch';
import solid from '@solidjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type PluginOption } from 'vite';

const consoleDir = import.meta.dirname;
const repoRoot = resolve(consoleDir, '../..');
const publicDir = resolve(
  consoleDir,
  process.env['PRODUCT_PUBLIC_DIR'] ?? 'public'
);

const linguiConfig = getConfig({
  configPath: resolve(repoRoot, 'lingui.solid.config.ts'),
});

const DEV_PORT = Number(process.env['VITE_PORT'] ?? 5173);

const FROZEN = process.env['PRODUCT_DEV_FROZEN'] === '1';

const canvasColor = JSON.stringify(COLOR_PALETTE.background);

function devPlugins(): PluginOption[] {
  return [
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
    sqliteWebAssets({
      repoRoot,
      sqlWorkersDir: resolve(publicDir, 'sql-workers'),
      sqliteWasmDir: resolve(publicDir, 'generated/sqlite-wasm'),
    }),
    tailwindcss(),
    linguiMacro({ descriptorFields: 'all', linguiConfig }),
    solid(),
    {
      name: 'report-chunk-modules',
      generateBundle(_options, bundle) {
        const wanted = new Set(['main', 'game-menu']);
        const chunks = Object.values(bundle).filter(
          (item) => item.type === 'chunk' && wanted.has(item.name)
        );
        writeFileSync(
          '/tmp/chunk-modules.json',
          JSON.stringify(
            chunks.map((item) =>
              item.type === 'chunk'
                ? {
                    name: item.name,
                    fileName: item.fileName,
                    bytes: Buffer.byteLength(item.code),
                    modules: Object.entries(item.modules)
                      .map(([id, meta]) => ({
                        id,
                        rendered: meta.renderedLength,
                      }))
                      .sort((a, b) => b.rendered - a.rendered),
                  }
                : null
            )
          )
        );
      },
    },
  ];
}

function devServer() {
  return {
    port: DEV_PORT,
    strictPort: true,
    watch: workspaceWatchOptions(),
    warmup: {
      clientFiles: [
        './src/root.ts',
        './src/main.tsx',
        './src/styles.css',
        '../../pkgs/feedback-client-ts/src/wall.ts',
        '../../pkgs/tailwind-shared-ts/src/tailwind.css',
        '../../pkgs/ui-root-client-ts/src/hosts.css',
      ],
    },
    ...(FROZEN ? { hmr: false, watch: null } : {}),
  };
}

export default defineConfig(({ mode }) => ({
  root: consoleDir,
  publicDir,
  envPrefix: ['VITE_'],
  plugins: devPlugins(),
  define: {
    'import.meta.env.APP_CANVAS_COLOR': canvasColor,
    'import.meta.env.MODE': JSON.stringify(mode),
  },
  server: devServer(),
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
    outDir: resolve(consoleDir, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    cssCodeSplit: true,
    assetsInlineLimit: 0,
  },
}));
