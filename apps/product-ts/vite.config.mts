// @io-wall-ok environment
import { resolve } from 'node:path';
import { brandHtmlPlugin } from '@libs/product-brand-shared-ts/brand-html';
import { getConfig } from '@lingui/conf';
import { feedbackDevPlugin } from '@pkgs/feedback-server-ts/vite';
import { sqliteWebAssets } from '@pkgs/sql-client-sqlite-web-server-ts/sqlite-web-assets';
import { artifactProtection } from '@pkgs/vite-workspace-resolver-server-ts/artifact-protection';
import { compactDesignTokens } from '@pkgs/vite-workspace-resolver-server-ts/compact-design-tokens';
import { designSystemViteSetup } from '@pkgs/vite-workspace-resolver-server-ts/design-system-plugins';
import { devFastReload } from '@pkgs/vite-workspace-resolver-server-ts/dev-fast-reload';
import { linguiMacro } from '@pkgs/vite-workspace-resolver-server-ts/lingui-macro';
import { openingChunks } from '@pkgs/vite-workspace-resolver-server-ts/opening-chunks';
import { splitIllustrations } from '@pkgs/vite-workspace-resolver-server-ts/split-illustrations';
import { stageDynamicEntry } from '@pkgs/vite-workspace-resolver-server-ts/stage-dynamic-entry';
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

const designSystem = designSystemViteSetup({
  documentFragments: {
    'browser-opening.html': resolve(
      repoRoot,
      'libs/app-root-client-ts/src/browser-opening.html'
    ),
    'browser-opening.css': resolve(
      repoRoot,
      'pkgs/ui-root-client-ts/src/browser-opening.css'
    ),
  },
  preloadDisplayFont: true,
});

function devPlugins(): PluginOption[] {
  return [
    compactDesignTokens(),
    splitIllustrations(),
    ...designSystem.plugins,
    brandHtmlPlugin(),
    artifactProtection(),
    feedbackDevPlugin({ repoRoot }),
    devFastReload({ preloadEntry: '/src/main.tsx' }),
    workspaceExportsResolver({ repoRoot, scopes: DEFAULT_WORKSPACE_SCOPES }),
    stageDynamicEntry('/src/main.tsx'),
    openingChunks({
      startup: '/src/root.ts',
      opening: '/src/main.tsx',
      openingGroups: [
        {
          name: 'opening-vendor',
          match: (id) => id.includes('/node_modules/'),
        },
        {
          name: 'opening-pkgs-shared',
          match: (id) => id.includes('/pkgs/') && id.includes('-shared-ts/'),
        },
        {
          name: 'opening-pkgs',
          match: (id) => id.includes('/pkgs/'),
        },
      ],
    }),
    sqliteWebAssets({
      repoRoot,
      sqlWorkersDir: resolve(publicDir, 'sql-workers'),
      sqliteWasmDir: resolve(publicDir, 'generated/sqlite-wasm'),
    }),
    tailwindcss(),
    linguiMacro({ descriptorFields: 'all', linguiConfig }),
    solid(),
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
        '../../libs/runtime-shared-ts/src/app-subs.ts',
        '../../libs/spaces-client-ts/src/spaces-screen.tsx',
      ],
    },
    ...(FROZEN ? { hmr: false, watch: null } : {}),
  };
}

export default defineConfig(({ mode, command }) => ({
  root: consoleDir,
  css:
    command === 'build'
      ? { modules: { generateScopedName: '_[hash:base64:9]' } }
      : {},
  publicDir,
  envPrefix: ['VITE_'],
  plugins: devPlugins(),
  define: {
    ...designSystem.define,
    'import.meta.env.MODE': JSON.stringify(mode),
  },
  server: devServer(),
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
  optimizeDeps: {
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
