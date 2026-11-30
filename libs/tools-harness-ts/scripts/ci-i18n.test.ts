import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BABEL_CONFIG_RELS,
  linguiCommand,
  scratchConfigSource,
} from './ci-i18n';
import {
  LINGUI_CATALOG_SOURCES,
  macrosOutsideCatalog,
  underCatalogSource,
} from './lingui-scope';
import { readTurboTasks } from './turbo-config';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const MACRO = "import { t } from '@lingui/core/macro';";

describe('lingui catalog scope', () => {
  test('underCatalogSource matches files inside a source dir only', () => {
    expect(underCatalogSource('libs/spaces-client-ts/src/x.tsx')).toBe(true);
    expect(underCatalogSource('libs/spaces-extra/src/x.tsx')).toBe(false);
    expect(underCatalogSource('apps/product-api-ts/src/api.ts')).toBe(false);
  });

  test('macrosOutsideCatalog lists macro files the extractor would skip', () => {
    expect(
      macrosOutsideCatalog([
        { path: 'libs/spaces-client-ts/src/spaces-screen.tsx', text: MACRO },
        { path: 'apps/product-api-ts/src/untranslated.tsx', text: MACRO },
        { path: 'apps/product-api-ts/src/plain.ts', text: 'export {};' },
        { path: 'apps/product-api-ts/tests/fixture.test.tsx', text: MACRO },
      ])
    ).toEqual(['apps/product-api-ts/src/untranslated.tsx']);
  });

  // regression: practice-tour-catalog-registration
  test('the catalog sources are sorted, so new packages do not all append to one line', () => {
    expect([...LINGUI_CATALOG_SOURCES]).toEqual(
      [...LINGUI_CATALOG_SOURCES].sort()
    );
  });

  // regression: practice-tour-catalog-registration
  test('practice tour source changes invalidate translation verification', () => {
    const source = 'libs/how-to-play-client-ts/src';
    expect(LINGUI_CATALOG_SOURCES).toContain(source);
    const tasks = readTurboTasks(REPO_ROOT);
    expect(tasks['@libs/tools-harness-ts#ci:i18n']?.inputs).toContain(
      `$TURBO_ROOT$/${source}/**/*.{ts,tsx}`
    );
  });

  for (const task of [
    '//#task:i18n:compile',
    '@libs/tools-harness-ts#ci:i18n',
  ]) {
    test(`turbo hashes exactly the catalog sources for ${task}`, () => {
      const inputs = readTurboTasks(REPO_ROOT)[task]?.inputs ?? [];
      const sources = inputs
        .filter((input) => input.endsWith('/**/*.{ts,tsx}'))
        .map((input) =>
          input
            .slice(0, -'/**/*.{ts,tsx}'.length)
            .replace(/^\$TURBO_ROOT\$\//, '')
        )
        .sort();
      expect(sources).toEqual([...LINGUI_CATALOG_SOURCES].sort());
    });
  }

  // regression: gate-inputs-name-missing-files
  test('ci:i18n hashes the config files the gate reads', () => {
    const inputs =
      readTurboTasks(REPO_ROOT)['@libs/tools-harness-ts#ci:i18n']?.inputs ?? [];
    for (const config of BABEL_CONFIG_RELS)
      expect(inputs).toContain(`$TURBO_ROOT$/${config}`);
  });

  test('the extracted catalog is never committed', () => {
    // regression: committed-lingui-catalog-merge-conflicts
    const ignore = readFileSync(join(REPO_ROOT, '.gitignore'), 'utf8');
    expect(ignore).toContain('libs/app-root-shared-ts/locales/*/messages.po');
  });
});

test('the verification extracts into scratch, never the committed catalog', () => {
  // regression: ci-i18n-rewrites-committed-catalog
  const source = scratchConfigSource('/repo');
  expect(source).toContain(
    "path: '<rootDir>/.cache/ci-i18n/{locale}/messages'"
  );
  expect(source).not.toContain('libs/app-root-shared-ts/locales');
  expect(source).toContain('rootDir: "/repo"');
});

test('the Lingui subcommands run as scripts under this Bun, never through bunx', () => {
  // regression: ci-i18n-bunx-reads-extractor-path-as-package
  const dist = 'C:/repo/node_modules/@lingui/cli/dist';
  const command = linguiCommand('C:/bun/bun.exe', dist, 'extract', ['--clean']);
  expect(command.cmd).toBe('C:/bun/bun.exe');
  expect(command.args[0]?.replaceAll('\\', '/')).toBe(
    `${dist}/lingui-extract.js`
  );
  expect(command.args.slice(1)).toEqual(['--clean']);
  expect(command.cmd).not.toContain('bunx');
  expect(command.args).not.toContain('lingui');
});

// regression: app-env-refusal-copy-outside-lingui-scope
test('refusal messages moved to app-env remain in the production catalog', () => {
  expect(
    macrosOutsideCatalog([
      {
        path: 'libs/app-env-client-ts/src/refused-change-copy.tsx',
        text: MACRO,
      },
      {
        path: 'libs/app-env-client-ts/src/refused-publication-copy.tsx',
        text: MACRO,
      },
    ])
  ).toEqual([]);
});
