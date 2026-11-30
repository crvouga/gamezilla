import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import { createJSXDecorator } from 'storybook-solidjs-vite';

export const withAppBehind = createJSXDecorator((Story) => (
  <ScrollView grow tone="background" flushEdge={false}>
    <EmptyState
      title="The app"
      body="Whatever was on screen when the bug report opened stays behind it."
    />
    <Story />
  </ScrollView>
));
