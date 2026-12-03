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

describe('Storybook fixtures', () => {
  for (const { root, name: file } of fixtures) {
    test(`${file} mounts without throwing`, async () => {
      const { default: Example } = (await import(new URL(file, root).href)) as {
        default: Component;
      };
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
