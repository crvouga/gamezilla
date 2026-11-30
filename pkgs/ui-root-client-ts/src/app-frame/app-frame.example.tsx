/** @jsxImportSource @solidjs/web */

import { AppBar } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import {
  AppFrameChromeProvider,
  useSetAppFrameHeader,
} from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { AppLogo } from '@pkgs/ui-root-client-ts/app-logo';
import { HouseIcon, SearchIcon, UserIcon } from '@pkgs/ui-root-client-ts/icons';
import { SpaceBar } from '@pkgs/ui-root-client-ts/space-shell';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

function OverrideDemo(): JSX.Element {
  useSetAppFrameHeader(
    <SpaceBar
      spaceName="Friday game night"
      title="Chess"
      onBack={() => undefined}
      onMembers={() => undefined}
      onMinimize={() => undefined}
    />
  );
  return (
    <p class="text">{'Body under a space bar that replaced the app bar.'}</p>
  );
}

function Header(): JSX.Element {
  return (
    <AppBar
      leading={<AppLogo name="acme" size={32} />}
      items={[
        {
          id: 'home',
          label: 'Home',
          icon: HouseIcon,
          active: true,
          onClick: () => undefined,
        },
        {
          id: 'search',
          label: 'Search',
          icon: SearchIcon,
          active: false,
          onClick: () => undefined,
        },
        {
          id: 'profile',
          label: 'Profile',
          icon: UserIcon,
          active: false,
          onClick: () => undefined,
        },
      ]}
    />
  );
}

export default function AppFrameExample(): JSX.Element {
  return (
    <ExampleRoot grow minHeight="md">
      <ExampleSection title="State A: the paper app bar (wide); compact navigates from the BottomTabBar instead">
        <AppFrameChromeProvider
          globalTrailing={<p class="text textCaption">{'Avatar'}</p>}
        >
          <AppFrame header={<Header />}>
            <p class="text">
              {'Content (wide: centered column on the surface backdrop).'}
            </p>
          </AppFrame>
        </AppFrameChromeProvider>
      </ExampleSection>
      <ExampleSection title="An open space: its SpaceBar replaces the app bar for its lifetime">
        <AppFrameChromeProvider>
          <AppFrame header={<Header />}>
            <OverrideDemo />
          </AppFrame>
        </AppFrameChromeProvider>
      </ExampleSection>
    </ExampleRoot>
  );
}
