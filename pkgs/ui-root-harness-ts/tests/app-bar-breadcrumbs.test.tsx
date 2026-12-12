import { expect, mock, test } from 'bun:test';
import { AppBar, LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import {
  AppFrameChromeProvider,
  useSetAppFrameHeader,
} from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { HouseIcon } from '@pkgs/ui-root-client-ts/icons';
import { ScreenBase } from '@pkgs/ui-root-client-ts/screen-base';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { createContext, createSignal, flush, Show, useContext } from 'solid-js';
import { renderUi } from './render';

const WIDE = { width: 1280, height: 900 };
const COMPACT = { width: 390, height: 844 };

type Breadcrumbs = Parameters<typeof ScreenBase>[0]['breadcrumbs'];

function Shell(props: { children: JSX.Element }): JSX.Element {
  return (
    <AppFrameChromeProvider screenNavigation>
      <AppFrame
        header={
          <AppBar
            items={[
              {
                id: 'profile',
                label: 'Profile tab',
                icon: HouseIcon,
                active: true,
                onClick: () => undefined,
              },
            ]}
          />
        }
      >
        {props.children}
      </AppFrame>
    </AppFrameChromeProvider>
  );
}

function Screen(props: {
  breadcrumbs: Breadcrumbs;
  actions?: { label: string; onClick: () => void }[];
}): JSX.Element {
  return (
    <ScreenBase
      screenId="screen"
      breadcrumbs={props.breadcrumbs}
      actions={props.actions?.map((action) => ({
        type: 'secondary' as const,
        ...action,
      }))}
      content={() => <p class="text">{'Body'}</p>}
    />
  );
}

// regression: shell-breadcrumb-pills
test('a subscreen’s breadcrumbs replace the destinations and give them back when it leaves', async () => {
  const ancestor = mock();
  const [open, setOpen] = createSignal(true);
  const [title, setTitle] = createSignal('Account');
  renderUi(
    () => (
      <Shell>
        <Show when={open()}>
          <Screen
            breadcrumbs={[
              { name: 'Profile', onClick: ancestor },
              { name: 'Settings', onClick: ancestor },
              { name: title() },
            ]}
          />
        </Show>
      </Shell>
    ),
    WIDE
  );
  expect(screen.queryByRole('button', { name: 'Profile tab' })).toBeNull();
  const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(nav.closest('[data-component="AppBar"]')).not.toBeNull();
  const heading = screen.getByRole('heading', { name: 'Account', level: 1 });
  expect(nav.contains(heading)).toBe(true);
  expect(document.querySelectorAll('h1')).toHaveLength(1);
  await userEvent.setup().click(screen.getByRole('link', { name: 'Profile' }));
  expect(ancestor).toHaveBeenCalledTimes(1);
  setTitle('Devices');
  flush();
  expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe(
    'Devices'
  );
  setOpen(false);
  flush();
  expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Profile tab' })).toBeTruthy();
});

// regression: shell-breadcrumb-label-without-role
test('a subscreen named by the bar’s heading is a region with that name', () => {
  renderUi(
    () => (
      <Shell>
        <Screen
          breadcrumbs={[
            { name: 'Friends', onClick: () => {} },
            { name: 'Ada' },
          ]}
        />
      </Shell>
    ),
    WIDE
  );
  for (const named of document.querySelectorAll('[aria-labelledby]'))
    expect(named.getAttribute('role')).not.toBeNull();
  expect(screen.getByRole('region', { name: 'Ada' })).toBeTruthy();
});

// regression: shell-breadcrumb-second-heading
test('a subscreen whose content holds its title keeps one page heading', () => {
  renderUi(
    () => (
      <Shell>
        <ScreenBase
          screenId="ended"
          titlePlacement="content"
          breadcrumbs={[
            { name: 'Spaces', onClick: () => {} },
            { name: 'This space has stopped' },
          ]}
          content={() => <h1 class="text">{'This space has stopped'}</h1>}
        />
      </Shell>
    ),
    WIDE
  );
  const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe(
    'This space has stopped'
  );
  const heading = screen.getByRole('heading', { level: 1 });
  expect(nav.contains(heading)).toBe(false);
  expect(document.querySelectorAll('h1')).toHaveLength(1);
});

test('a root screen keeps the destinations and its own title', () => {
  renderUi(
    () => (
      <Shell>
        <Screen breadcrumbs={[{ name: 'Spaces' }]} />
      </Shell>
    ),
    WIDE
  );
  expect(screen.getByRole('button', { name: 'Profile tab' })).toBeTruthy();
  const heading = screen.getByRole('heading', { name: 'Spaces', level: 1 });
  expect(heading.closest('[data-component="AppBar"]')).toBeNull();
});

test('a subscreen keeps its actions in the page', async () => {
  const save = mock();
  renderUi(
    () => (
      <Shell>
        <Screen
          breadcrumbs={[
            { name: 'Profile', onClick: () => {} },
            { name: 'Editor' },
          ]}
          actions={[{ label: 'Save', onClick: save }]}
        />
      </Shell>
    ),
    WIDE
  );
  await userEvent.setup().click(screen.getByRole('button', { name: 'Save' }));
  expect(save).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
});

test('a phone keeps the screen’s own back and title bar', () => {
  renderUi(
    () => (
      <Shell>
        <Screen
          breadcrumbs={[
            { name: 'Profile', onClick: () => {} },
            { name: 'Editor' },
          ]}
        />
      </Shell>
    ),
    COMPACT
  );
  expect(document.querySelector('[data-component="AppBar"]')).toBeNull();
  expect(screen.getByRole('button', { name: /back/i })).toBeTruthy();
});

function OwnBar(props: { children: JSX.Element }): JSX.Element {
  useSetAppFrameHeader(false);
  return <>{props.children}</>;
}

test('a subscreen under a bar of its own keeps its trail in the page', () => {
  renderUi(
    () => (
      <Shell>
        <OwnBar>
          <Screen
            breadcrumbs={[
              { name: 'Space', onClick: () => {} },
              { name: 'Rules' },
            ]}
          />
        </OwnBar>
      </Shell>
    ),
    WIDE
  );
  expect(document.querySelector('[data-component="AppBar"]')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Rules', level: 1 })).toBeTruthy();
});

// regression: shell-breadcrumb-jsx-title
test('a JSX breadcrumb title mounts once, as the one page heading', () => {
  renderUi(
    () => (
      <Shell>
        <Screen
          breadcrumbs={[{ name: 'Profile' }, { name: <em>Username</em> }]}
        />
      </Shell>
    ),
    WIDE
  );
  expect(
    screen.getByRole('heading', { name: 'Username', level: 1 })
  ).toBeTruthy();
  expect(document.querySelectorAll('em')).toHaveLength(1);
});

// regression: shell-breadcrumb-label-context
test('a breadcrumb label keeps its screen’s context and mounts once', () => {
  const LabelContext = createContext('Missing context');
  let mounts = 0;
  function Label(): JSX.Element {
    mounts++;
    return <span>{useContext(LabelContext)}</span>;
  }
  renderUi(
    () => (
      <Shell>
        <LabelContext value="Scoped username">
          <Screen
            breadcrumbs={[
              { name: 'Profile', onClick: () => {} },
              {
                get name() {
                  return <Label />;
                },
              },
            ]}
          />
        </LabelContext>
      </Shell>
    ),
    WIDE
  );
  expect(screen.getByRole('heading', { name: 'Scoped username' })).toBeTruthy();
  expect(mounts).toBe(1);
});

test('reopening a minimized space is immediate, with no view transition', async () => {
  const transition = mock((update: () => void) => update());
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: transition,
  });
  const onOpen = mock();
  try {
    renderUi(
      () => (
        <LiveSpacePill title="Chess" label="Return to Chess" onOpen={onOpen} />
      ),
      WIDE
    );
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Return to Chess' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(transition).not.toHaveBeenCalled();
  } finally {
    Reflect.deleteProperty(document, 'startViewTransition');
  }
});

test('an ancestor named by markup with only onClick still shows the breadcrumb trail', () => {
  renderUi(
    () => (
      <Shell>
        <Screen
          breadcrumbs={[
            { name: <span>{'Profile'}</span>, onClick: () => {} },
            { name: 'Avatar' },
          ]}
        />
      </Shell>
    ),
    WIDE
  );
  const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(nav.textContent).toContain('Profile');
  expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe(
    'Avatar'
  );
});
