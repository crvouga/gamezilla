/** @jsxImportSource @solidjs/web */
/** The compact bottom navigation, as a person and a listener meet it. */

import { describe, expect, mock, test } from 'bun:test';
import {
  requiredContext,
  requiredOwned,
} from '@pkgs/a11y-shared-ts/aria-rules';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import {
  BottomTabBar,
  type BottomTabBarItem,
} from '@pkgs/ui-root-client-ts/bottom-tab-bar';
import { HouseIcon, SearchIcon, UserIcon } from '@pkgs/ui-root-client-ts/icons';
import { fireEvent, screen } from '@solidjs/testing-library';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { renderUi } from './render';

const COMPACT = { width: 390, height: 800 };

/** Whether an item's picture tile is the raised current one. */
function tile(item: Element): string {
  return (
    item
      .querySelector('[data-slot="indicator"]')
      ?.getAttribute('data-current') ?? ''
  );
}

describe('BottomTabBar', () => {
  test('is a named navigation landmark of buttons with the current page marked', async () => {
    const user = userEvent.setup();
    const [current, setCurrent] = createSignal('home');
    const onSearch = mock(() => setCurrent('search'));
    const items: BottomTabBarItem[] = [
      {
        id: 'home',
        label: 'Home',
        icon: HouseIcon,
        get current() {
          return current() === 'home';
        },
        onPress: () => setCurrent('home'),
        dataSet: { testid: 'tab-home' },
      },
      {
        id: 'search',
        label: 'Search',
        icon: SearchIcon,
        get current() {
          return current() === 'search';
        },
        onPress: onSearch,
        badge: '3',
      },
    ];
    renderUi(() => <BottomTabBar aria-label="Main" items={items} />, COMPACT);
    const failures = auditTree(document.body, [requiredOwned, requiredContext]);
    expect(failures.map(formatFailure)).toEqual([]);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    // A floating paper bar, clear of the home indicator.
    expect(nav.getAttribute('data-shape')).toBe('bar');
    expect(nav.closest('[data-component="BottomTabBar"]')?.className).toMatch(
      /\bsafeBottom\b/
    );
    expect(screen.queryByRole('tablist')).toBeNull();
    const home = screen.getByRole('button', { name: 'Home' });
    expect(home.getAttribute('data-testid')).toBe('tab-home');
    expect(home.getAttribute('aria-current')).toBe('page');
    // The badge is shown, but the accessible name stays the label.
    const search = screen.getByRole('button', { name: 'Search' });
    expect(search.textContent).toContain('3');
    expect(search.hasAttribute('aria-current')).toBe(false);
    // The whole 56px cell takes the press, not only the picture.
    expect(home.className).toMatch(/\bh-14\b/);
    // Only the current page's tile is raised plastic.
    expect(tile(home)).toBe('true');
    expect(tile(search)).toBe('false');
    await user.click(search);
    expect(onSearch).toHaveBeenCalledTimes(1);
    // Updated in place: the same element is now the current page.
    expect(search.getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Search' }) === search).toBe(
      true
    );
    expect(home.hasAttribute('aria-current')).toBe(false);
    expect(tile(search)).toBe('true');
    expect(tile(home)).toBe('false');
  });

  test('every destination is reached with Tab and opened with Enter', async () => {
    const user = userEvent.setup();
    const onSearch = mock();
    renderUi(
      () => (
        <BottomTabBar
          aria-label="Main"
          items={[
            { id: 'home', label: 'Home', icon: HouseIcon, current: true },
            {
              id: 'search',
              label: 'Search',
              icon: SearchIcon,
              current: false,
              onPress: onSearch,
            },
          ]}
        />
      ),
      COMPACT
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Home' })
    );
    await user.tab();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Search' })
    );
    await user.keyboard('{Enter}');
    expect(onSearch).toHaveBeenCalledTimes(1);
  });

  test('href items are links; onPress takes a plain click, modified clicks stay the browser’s', () => {
    const onPress = mock();
    renderUi(
      () => (
        <BottomTabBar
          aria-label="Main"
          items={[
            {
              id: 'profile',
              label: 'Profile',
              icon: UserIcon,
              current: false,
              href: '/profile',
              onPress,
            },
          ]}
        />
      ),
      COMPACT
    );
    const link = screen.getByRole('link', { name: 'Profile' });
    expect(link.getAttribute('href')).toBe('/profile');
    const plain = fireEvent.click(link);
    expect(plain).toBe(false);
    expect(onPress).toHaveBeenCalledTimes(1);
    const modified = fireEvent.click(link, { metaKey: true });
    expect(modified).toBe(true);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
