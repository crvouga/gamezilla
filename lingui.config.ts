import { defineConfig } from '@lingui/cli';
import { formatter } from '@lingui/format-po';

import { LINGUI_CATALOG_SOURCES } from './libs/tools-harness-ts/scripts/lingui-scope';

export const LINGUI_CATALOG_INCLUDE = LINGUI_CATALOG_SOURCES.map(
  (dir) => `<rootDir>/${dir}`
);

export const LINGUI_JSX_MACRO_PACKAGES = [
  '@pkgs/lingui-solid-client-ts/macro',
] as const;

export default defineConfig({
  sourceLocale: 'en',
  locales: ['en'],
  compileNamespace: 'ts',
  format: formatter({ origins: true, lineNumbers: false }),
  macro: {
    jsxPackage: [...LINGUI_JSX_MACRO_PACKAGES],
  },
  catalogs: [
    {
      path: '<rootDir>/libs/app-root-shared-ts/locales/{locale}/messages',
      include: [...LINGUI_CATALOG_INCLUDE],
      exclude: [
        '**/node_modules/**',
        '**/dist/**',
        '**/tests/**',
        '**/*.test.{ts,tsx}',
      ],
    },
  ],
});
