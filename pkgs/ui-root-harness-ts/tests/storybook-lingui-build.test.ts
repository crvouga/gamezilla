import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import type { JSX } from '@solidjs/web';
import { renderUi } from './render';

type FixtureOutput = { code: string; pluginNames: string[] };
type UnratedModule = { unrated: () => JSX.Element };

function isFixtureOutput(value: unknown): value is FixtureOutput {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string' &&
    'pluginNames' in value &&
    Array.isArray(value.pluginNames) &&
    value.pluginNames.every((name) => typeof name === 'string')
  );
}

function isUnratedModule(value: unknown): value is UnratedModule {
  return (
    typeof value === 'object' &&
    value !== null &&
    'unrated' in value &&
    typeof value.unrated === 'function'
  );
}

// regression: storybook-lingui-macro-lowered-before-translation
// regression: storybook-preset-solid-compiler-skips-lingui
// regression: storybook-vite-config-imported-in-browser
test('the preview uses one Solid compiler and renders the translated Unrated game fact', async () => {
  const build = Bun.spawnSync(
    [process.execPath, resolve(import.meta.dir, 'storybook-lingui-fixture.ts')],
    { stdout: 'pipe', stderr: 'pipe' }
  );
  expect(build.exitCode, build.stderr.toString()).toBe(0);
  const output: unknown = JSON.parse(build.stdout.toString());
  if (!isFixtureOutput(output))
    throw new Error('The Lingui fixture printed an unexpected shape');
  const { code, pluginNames } = output;
  expect(pluginNames.filter((name) => name === 'solid')).toHaveLength(1);
  const loaded: unknown = await import(
    `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
  );
  if (!isUnratedModule(loaded))
    throw new Error('The built preview does not export `unrated`');
  const screen = renderUi(loaded.unrated);
  expect(screen.getByText('Unrated')).toBeInTheDocument();
});
