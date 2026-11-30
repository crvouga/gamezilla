// @io-wall-ok

import { resolve } from 'node:path';
import { getConfig } from '@lingui/conf';
import { linguiMacro } from '@pkgs/vite-workspace-resolver-server-ts/lingui-macro';
import solid from '@solidjs/vite-plugin';
import { defineConfig } from 'vite';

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
