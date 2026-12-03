import { DismissibleBannerPortalProvider } from '@pkgs/ui-root-client-ts/dismissible-top-banner';
import { createJSXDecorator } from 'storybook-solidjs-vite';

export const withBannerHost = createJSXDecorator((Story) => (
  <DismissibleBannerPortalProvider>
    <Story />
  </DismissibleBannerPortalProvider>
));
