// @io-wall-ok — Storybook build composition root

import { resolve } from 'node:path';
import { getConfig } from '@lingui/conf';
import { linguiMacro } from '@pkgs/vite-workspace-resolver-server-ts/lingui-macro';
import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'vite';

// The framework detects Solid in this base config before it adds its default compiler.
// Lingui must see the original JSX before Solid lowers component references.
export default defineConfig({
  plugins: [
    linguiMacro({
      descriptorFields: 'all',
      linguiConfig: getConfig({
        configPath: resolve(
          import.meta.dirname,
          '../../lingui.solid.config.ts'
        ),
      }),
    }),
    solid(),
  ],
});
