// @io-wall-ok — browser conformance build composition root.

import { resolve } from 'node:path';
import { getConfig } from '@lingui/conf';
import { linguiMacro } from '@pkgs/vite-workspace-resolver-server-ts/lingui-macro';
import { workspaceExportsResolver } from '@pkgs/vite-workspace-resolver-server-ts/vite-workspace-resolver';
import solid from '@solidjs/vite-plugin';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

const repoRoot = resolve(import.meta.dirname, '../..');
export default defineConfig({
  root: resolve(import.meta.dirname, 'src'),
  optimizeDeps: { exclude: ['@ui-sdk/core'] },
  plugins: [
    workspaceExportsResolver({ repoRoot, scopes: { '@pkgs': 'pkgs' } }),
    tailwindcss(),
    linguiMacro({
      descriptorFields: 'all',
      linguiConfig: getConfig({
        configPath: resolve(repoRoot, 'lingui.solid.config.ts'),
      }),
    }),
    solid(),
  ],
  define: { 'import.meta.env.VITE_TEST_HOOKS': '"1"' },
  build: {
    outDir: resolve(import.meta.dirname, '.cache/browser-app'),
    emptyOutDir: true,
  },
});
