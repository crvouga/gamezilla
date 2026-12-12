// @io-wall-ok filesystem

import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_WORKSPACE_SCOPES,
  workspaceExportsResolver,
} from '@pkgs/vite-workspace-resolver-server-ts/vite-workspace-resolver';
import { workspaceWatchOptions } from '@pkgs/vite-workspace-resolver-server-ts/workspace-watch';
import tailwindcss from '@tailwindcss/vite';
import type { StorybookConfig } from 'storybook-solidjs-vite';
import { configureDocgen } from './docgen';
import { previewAnnotations } from './entrypoints';

const root = resolve(import.meta.dirname, '../../..');
const storyDirectories = ['pkgs', 'libs']
  .flatMap((tier) =>
    readdirSync(resolve(root, tier))
      .filter(
        (name) =>
          name.endsWith('-client-ts') &&
          existsSync(resolve(root, tier, name, 'src')) &&
          readdirSync(resolve(root, tier, name, 'src'), {
            recursive: true,
          }).some((file) => String(file).endsWith('.stories.tsx'))
      )
      .map((name) => resolve(root, tier, name, 'src'))
  )
  .sort();
const playInput = resolve(import.meta.dirname, 'play-input.ts');
const PLAY_SOURCE = /\.(?:stories|example)\.tsx(?:$|\?)/;
const TEST_IMPORT =
  /import \{([^}]*)\buserEvent\b,?([^}]*)\} from 'storybook\/test'/;
const realPlayInput = {
  name: 'real-play-input',
  enforce: 'pre' as const,
  transform: (code: string, id: string) =>
    PLAY_SOURCE.test(id)
      ? code.replace(
          TEST_IMPORT,
          (_whole, before: string, after: string) =>
            `import { userEvent } from '${playInput}'; import {${before}${after}} from 'storybook/test'`
        )
      : undefined,
};
const config: StorybookConfig = {
  framework: { name: 'storybook-solidjs-vite', options: { docgen: false } },
  stories: storyDirectories.filter((p) => p.endsWith('spaces-client-ts/src') || p.endsWith('auth-client-ts/src')).map((directory) => ({
    directory,
    files: directory.endsWith('spaces-client-ts/src') ? 'space-device-control-bar.stories.tsx' : 'sign-in-modal-view.stories.tsx',
  })),
  previewAnnotations: previewAnnotations.map((path) => resolve(root, path)),
  addons: [
    '@storybook/addon-docs',
    '@storybook/addon-a11y',
    '@storybook/addon-mcp',
  ],
  features: {
    componentsManifest: true,
    sidebarOnboardingChecklist: false,
    menuOnboardingChecklist: false,
  },
  core: { disableTelemetry: true },
  async viteFinal(config) {
    for (const plugin of config.plugins ?? []) {
      if (plugin && typeof plugin === 'object' && 'name' in plugin)
        configureDocgen(plugin, storyDirectories);
    }
    config.plugins = [
      realPlayInput,
      ...(config.plugins ?? []),
      workspaceExportsResolver({
        repoRoot: root,
        scopes: DEFAULT_WORKSPACE_SCOPES,
      }),
      tailwindcss(),
    ];
    config.optimizeDeps = {
      ...config.optimizeDeps,
      exclude: [...(config.optimizeDeps?.exclude ?? []), '@ui-sdk/core'],
    };
    config.resolve = {
      ...config.resolve,
      dedupe: ['solid-js', '@solidjs/web', '@lingui/core'],
    };
    config.server = {
      ...config.server,
      watch: workspaceWatchOptions(),
    };
    config.define = {
      ...config.define,
      'import.meta.env.VITE_TEST_HOOKS': JSON.stringify('1'),
    };
    return config;
  },
};
export default config;
