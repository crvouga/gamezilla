import { spaceStoryViewpoint } from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import type { Component } from 'solid-js';

function isExampleModule(value: unknown): value is { default: Component } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'default' in value &&
    typeof value.default === 'function'
  );
}

export async function loadExample(file: string, root: URL): Promise<Component> {
  const loaded: unknown = await import(new URL(file, root).href);
  if (!isExampleModule(loaded))
    throw new Error(`${file} has no default component export`);
  if (!root.pathname.endsWith('/space-ui-client-ts/src/'))
    return loaded.default;

  const args = {
    viewpoint: spaceStoryViewpoint('host'),
    game: 'lightCycles',
    ready: true,
  };
  const Example: Component<typeof args> = loaded.default;
  return () => <Example {...args} />;
}
