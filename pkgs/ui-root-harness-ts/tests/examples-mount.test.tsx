import { describe, expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

const sourceRoots = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => new URL(`../../${name}/src/`, import.meta.url));
const fixtures = sourceRoots
  .flatMap((root) =>
    readdirSync(root, { recursive: true })
      .map((file) => slashPath(String(file)))
      .filter((name) => name.endsWith('.example.tsx'))
      .map((name) => ({ root, name }))
  )
  .sort((a, b) => a.name.localeCompare(b.name));

import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import type { Component } from 'solid-js';
import { renderUi } from './render';

function isComponent(value: unknown): value is Component {
  return typeof value === 'function';
}

function defaultComponent(loaded: unknown): Component {
  if (
    typeof loaded !== 'object' ||
    loaded === null ||
    !('default' in loaded) ||
    !isComponent(loaded.default)
  )
    throw new Error('Storybook fixture has no default component export');
  return loaded.default;
}

describe('Storybook fixtures', () => {
  for (const { root, name: file } of fixtures) {
    test(`${file} mounts without throwing`, async () => {
      const Example = defaultComponent(await import(new URL(file, root).href));
      const { unmount } = renderUi(() => (
        <SurfaceStackProvider>
          <Example />
        </SurfaceStackProvider>
      ));
      expect(
        document.querySelector('[data-component="ExampleRoot"]'),
        file
      ).not.toBeNull();
      unmount();
    });
  }
});
