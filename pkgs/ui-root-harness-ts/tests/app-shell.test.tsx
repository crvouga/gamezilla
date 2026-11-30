/** @jsxImportSource @solidjs/web */
/**
 * The shell's three states: the app bar (A), an open space's bar in its
 * place (B), and the app bar with a minimized space's pill (C). Only one
 * bar ever shows.
 */

import { describe, expect, mock, test } from 'bun:test';
import { AppBar, LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import {
  AppFrameChromeProvider,
  usePublishLiveSpace,
  useSetAppFrameHeader,
} from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { HouseIcon, SettingsIcon } from '@pkgs/ui-root-client-ts/icons';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { createSignal, flush, Show } from 'solid-js';
import { mustQuery, renderUi } from './render';

const WIDE = { width: 1280, height: 900 };
const COMPACT = { width: 390, height: 844 };

function Bar(props: { onSettings?: () => void }): JSX.Element {
  return (
    <AppBar
      leading={<p class="text">{'Logo'}</p>}
      items={[
        {
          id: 'home',
          label: 'Home',
          icon: HouseIcon,
          active: true,
          onClick: () => undefined,
        },
        {
          id: 'settings',
          label: 'Settings',
          icon: SettingsIcon,
          active: false,
          onClick: () => props.onSettings?.(),
        },
      ]}
    />
  );
}

/** A screen that draws its own bar for its lifetime, like an open space. */
function OpenSpace(): JSX.Element {
  useSetAppFrameHeader(false);
  return <p class="text">{'Space bar and board'}</p>;
}

/** A space minimized while the person is elsewhere: its pill. */
function MinimizedSpace(props: { onOpen: () => void }): JSX.Element {
  usePublishLiveSpace(
    <LiveSpacePill
      title="Chess"
      detail="your turn"
      label="Return to Chess, your turn"
      onOpen={props.onOpen}
    />
  );
  return null;
}

function renderShell(body: () => JSX.Element, size = WIDE) {
  return renderUi(
    () => (
      <AppFrameChromeProvider
        globalTrailing={<p class="text">{'Account menu'}</p>}
      >
        <AppFrame header={<Bar />}>{body()}</AppFrame>
      </AppFrameChromeProvider>
    ),
    size
  );
}

describe('AppBar', () => {
  test('is a floating banner with a navigation of current-page buttons and the account', async () => {
    const user = userEvent.setup();
    const onSettings = mock();
    renderUi(
      () => (
        <AppFrameChromeProvider
          globalTrailing={<p class="text">{'Account menu'}</p>}
        >
          <Bar onSettings={onSettings} />
        </AppFrameChromeProvider>
      ),
      WIDE
    );
    const bar = mustQuery('[data-component="AppBar"]');
    expect(bar.tagName).toBe('HEADER');
    expect(bar.getAttribute('data-shape')).toBe('bar');
    expect(screen.getByRole('banner') === bar).toBe(true);
    const nav = screen.getByRole('navigation', { name: 'Navigation' });
    expect(
      screen.getByRole('button', { name: 'Home' }).getAttribute('aria-current')
    ).toBe('page');
    expect(
      screen
        .getByRole('button', { name: 'Settings' })
        .hasAttribute('aria-current')
    ).toBe(false);
    expect(nav.contains(screen.getByText('Account menu'))).toBe(false);
    expect(bar.contains(screen.getByText('Account menu'))).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onSettings).toHaveBeenCalledTimes(1);
  });
});

describe('the shell’s three states', () => {
  test('A: wide layouts float the app bar over the content', () => {
    renderShell(() => <p class="text">{'Lobby'}</p>);
    const header = mustQuery('[data-region="header"]');
    expect(header.querySelector('[data-component="AppBar"]')).not.toBeNull();
    expect(screen.getByText('Lobby')).toBeTruthy();
  });

  test('A: compact layouts never draw the app bar', () => {
    renderShell(() => <p class="text">{'Lobby'}</p>, COMPACT);
    expect(document.querySelector('[data-component="AppBar"]')).toBeNull();
    expect(screen.getByText('Lobby')).toBeTruthy();
  });

  // regression: account-menu-twice-beside-sidebar
  test('B: an open space replaces the app bar, so its account menu never shows twice', () => {
    const [inSpace, setInSpace] = createSignal(false);
    renderShell(() => (
      <Show when={inSpace()} fallback={<p class="text">{'Lobby'}</p>}>
        <OpenSpace />
      </Show>
    ));
    expect(screen.getAllByText('Account menu')).toHaveLength(1);
    setInSpace(true);
    flush();
    expect(document.querySelector('[data-component="AppBar"]')).toBeNull();
    expect(screen.queryByText('Account menu')).toBeNull();
    setInSpace(false);
    flush();
    expect(document.querySelector('[data-component="AppBar"]')).not.toBeNull();
  });

  test('B: an open space and a tab screen share one column, so their edges match', () => {
    const [inSpace, setInSpace] = createSignal(false);
    renderShell(() => (
      <Show when={inSpace()} fallback={<p class="text">{'Lobby'}</p>}>
        <OpenSpace />
      </Show>
    ));
    const before = mustQuery('[data-region="column"]');
    setInSpace(true);
    flush();
    expect(mustQuery('[data-region="column"]')).toBe(before);
  });

  test('C: a minimized space shows its return control below the app bar and takes it back', async () => {
    const user = userEvent.setup();
    const onOpen = mock();
    const [minimized, setMinimized] = createSignal(true);
    renderShell(() => (
      <Show when={minimized()}>
        <MinimizedSpace onOpen={onOpen} />
      </Show>
    ));
    flush();
    const pill = screen.getByRole('button', {
      name: 'Return to Chess, your turn',
    });
    expect(mustQuery('[data-component="AppBar"]').contains(pill)).toBe(false);
    expect(mustQuery('[data-region="header"]').contains(pill)).toBe(true);
    await user.click(pill);
    expect(onOpen).toHaveBeenCalledTimes(1);
    setMinimized(false);
    flush();
    expect(
      screen.queryByRole('button', { name: 'Return to Chess, your turn' })
    ).toBeNull();
  });
});
