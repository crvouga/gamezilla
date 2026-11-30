/** @jsxImportSource @solidjs/web */

import {
  BottomTabBar,
  type BottomTabBarItem,
} from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import {
  BellIcon,
  HouseIcon,
  SearchIcon,
  UserIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { ExampleSection } from '../../storybook/fixtures/example-section';

const DESTINATIONS = [
  { id: 'home', label: 'Home', icon: HouseIcon },
  { id: 'search', label: 'Search', icon: SearchIcon },
  { id: 'activity', label: 'Activity', icon: BellIcon, badge: '3' },
  { id: 'profile', label: 'Profile', icon: UserIcon },
] as const;

function InteractiveTabBar(): JSX.Element {
  const [current, setCurrent] = createSignal('home');
  const items = DESTINATIONS.map(
    (destination): BottomTabBarItem => ({
      ...destination,
      get current() {
        return current() === destination.id;
      },
      onPress: () => setCurrent(destination.id),
    })
  );
  return <BottomTabBar aria-label="Example navigation" items={items} />;
}

export default function TabBarExample(): JSX.Element {
  return (
    <ExampleRoot>
      <ExampleSection title="Buttons: press to move the current page; badge on Activity">
        <InteractiveTabBar />
      </ExampleSection>
      <ExampleSection title="Links: each item is a real link (open in a new tab works)">
        <BottomTabBar
          aria-label="Example links"
          items={[
            {
              id: 'home',
              label: 'Home',
              icon: HouseIcon,
              current: false,
              href: '#home',
            },
            {
              id: 'search',
              label: 'Search',
              icon: SearchIcon,
              current: true,
              href: '#search',
            },
            {
              id: 'profile',
              label: 'A long destination label',
              icon: UserIcon,
              current: false,
              href: '#profile',
            },
          ]}
        />
      </ExampleSection>
    </ExampleRoot>
  );
}
