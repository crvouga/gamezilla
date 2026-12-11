import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createJSXDecorator } from 'storybook-solidjs-vite';

export const withScreenBehind = createJSXDecorator((Story) => (
  <StackVertical gap="md" padding="lg" minHeight="screen">
    <EmptyState
      icon={GamesArt}
      title="No spaces yet"
      body="Start one and invite your friends to play."
    />
    <Story />
  </StackVertical>
));

/** A whole screen, so a fill state stands centered in its area. */
export const withScreen = createJSXDecorator((Story) => (
  <StackVertical padding="lg" minHeight="screen">
    <Story />
  </StackVertical>
));

export const withToolbar = createJSXDecorator((Story) => (
  <StackHorizontal gap="md" padding="lg" align="center">
    <Button title="Browse spaces" intent="neutral" variant="outline" />
    <Story />
  </StackHorizontal>
));

/** What a person allowed to host sees in the gate's place. */
export function StoryHostButton(): JSX.Element {
  return <Button title="Host a space" onClick={() => undefined} />;
}
