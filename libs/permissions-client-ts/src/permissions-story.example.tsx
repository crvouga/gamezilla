import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { createJSXDecorator } from 'storybook-solidjs-vite';

export const withScreenBehind = createJSXDecorator((Story) => (
  <StackVertical gap="md" padding="lg" minHeight="screen">
    <P>Spaces you host appear here.</P>
    <Story />
  </StackVertical>
));

export const withToolbar = createJSXDecorator((Story) => (
  <StackHorizontal gap="md" padding="lg" align="center">
    <Button title="Browse spaces" intent="neutral" variant="outline" />
    <Story />
  </StackHorizontal>
));
