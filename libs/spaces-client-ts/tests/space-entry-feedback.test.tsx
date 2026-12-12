import { afterEach, expect, test } from 'bun:test';
import type {
  SpaceJoinConnection,
  SpaceJoinStatus,
} from '@libs/spaces-client-ts/space-join-screen-view';
import { SpaceJoinScreenView } from '@libs/spaces-client-ts/space-join-screen-view';
import { SpaceStoppedScreenView } from '@libs/spaces-client-ts/space-stopped-screen-view';
import { JOINED_SPACE } from '@libs/spaces-client-ts/spaces-story.example';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { StaticAppRouterProvider } from '@pkgs/ui-root-client-ts/app-router';
import { SpinnerProvider } from '@pkgs/ui-root-client-ts/spinner-context';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function mount(child: () => JSX.Element, width = 390) {
  const time = createHarnessClock();
  return renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width, height: 844 }}>
        <StaticAppRouterProvider
          router={{
            push: () => undefined,
            replace: () => undefined,
            back: () => undefined,
            canGoBack: () => false,
          }}
        >
          {child()}
        </StaticAppRouterProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

function Join(props: {
  status: SpaceJoinStatus;
  connection: SpaceJoinConnection;
  needsConnection: boolean;
  joinPending?: boolean;
}) {
  return (
    <SpaceJoinScreenView
      title={JOINED_SPACE.title}
      status={props.status}
      connection={props.connection}
      needsConnection={props.needsConnection}
      space={JOINED_SPACE}
      canLeave={false}
      joinPending={props.joinPending === true}
      joinDisabled={false}
      onJoin={() => Promise.resolve()}
      onLeave={() => undefined}
      onBackToSpaces={() => undefined}
      onRetry={() => Promise.resolve()}
    />
  );
}

test('checking a host explains the wait, then offers Join when ready (regression: space-host-check-has-no-feedback)', () => {
  const [connection, setConnection] =
    createSignal<SpaceJoinConnection>('loading');
  mount(() => (
    <Join status="live" connection={connection()} needsConnection={false} />
  ));
  expect(screen.getByText('Checking the host’s connection…')).toBeTruthy();
  expect(
    screen.queryByText('Join to see who is here and hang out.')
  ).toBeNull();
  expect(screen.queryByTestId(Handles.spaceJoin)).toBeNull();
  setConnection('ready');
  flush();
  expect(screen.queryByText('Checking the host’s connection…')).toBeNull();
  expect(screen.getByTestId(Handles.spaceJoin)).toBeTruthy();
});

test('an offline invitation explains the connection requirement once (regression: space-offline-notice-duplicated)', () => {
  const view = mount(() => (
    <Join status="offline" connection="offline" needsConnection />
  ));
  expect(
    view.container.querySelectorAll('[data-testid="spaces-need-connection"]')
  ).toHaveLength(1);
  expect(
    view.container.querySelectorAll('[data-component="Notice"]')
  ).toHaveLength(0);
  expect(view.container.textContent).toContain('Back to Spaces');
});

test('a join that cannot go on heads its centred message with the screen title, once', () => {
  const states: readonly SpaceJoinStatus[] = [
    'loading',
    'unavailable',
    'missing',
    'offline',
  ];
  for (const width of [390, 1280]) {
    for (const status of states) {
      const view = mount(
        () => (
          <Join status={status} connection="offline" needsConnection={false} />
        ),
        width
      );
      const headings = view.container.querySelectorAll('h1');
      expect(headings).toHaveLength(1);
      const heading = headings[0];
      expect(
        heading?.closest('[data-component="SpaceRecoveryState"]')
      ).not.toBeNull();
      const title = heading?.textContent ?? '';
      expect(view.container.textContent?.split(title)).toHaveLength(2);
      cleanup();
    }
  }
});

test('an unanswered join floats beside the check action and clears when confirmed (regression: space-unconfirmed-join-inline)', () => {
  const [pending, setPending] = createSignal(true);
  mount(() => (
    <Join
      status="live"
      connection="ready"
      needsConnection={false}
      joinPending={pending()}
    />
  ));
  const notice = screen.getByTestId(Handles.spaceJoinNotConfirmed);
  expect(notice.closest('[data-component="ToastStack"]')).not.toBeNull();
  expect(screen.getByTestId(Handles.spaceJoin).textContent).toContain(
    "Check if I'm in"
  );
  setPending(false);
  flush();
  expect(screen.queryByTestId(Handles.spaceJoinNotConfirmed)).toBeNull();
});

test('a stopped space says so like every space that cannot go on, with a way back', () => {
  let returned = false;
  mount(() => (
    <SpaceStoppedScreenView
      title="Friday game night"
      hostName="Avery"
      onBackToSpaces={() => {
        returned = true;
      }}
    />
  ));

  const recoveryState = screen
    .getByText('Friday game night, hosted by Avery')
    .closest('[data-component="SpaceRecoveryState"]');
  const heading = screen.getByRole('heading', {
    level: 1,
    name: 'This space has stopped',
  });
  const back = screen.getByTestId(Handles.spaceStoppedBack);
  expect(recoveryState).not.toBeNull();
  expect(recoveryState?.contains(heading)).toBe(true);
  expect(recoveryState?.contains(back)).toBe(true);
  const bar = screen
    .getByTestId(Handles.spaceStopped)
    .querySelector('[data-component="SpaceBar"]');
  expect(bar).not.toBeNull();
  expect(bar?.contains(screen.getByTestId(Handles.spaceBackToSpaces))).toBe(
    true
  );
  fireEvent.click(back);
  expect(returned).toBe(true);
  returned = false;
  fireEvent.click(screen.getByTestId(Handles.spaceBackToSpaces));
  expect(returned).toBe(true);
});

test('an unanswered space is replaced whole, in the same slots, by a missing space', () => {
  const [status, setStatus] = createSignal<SpaceJoinStatus>('loading');
  const view = mount(() => (
    <SpinnerProvider quietActivity={() => true}>
      <Join status={status()} connection="ready" needsConnection={false} />
    </SpinnerProvider>
  ));
  const icon = view.container.querySelector(
    '[data-component="StateBlockIcon"]'
  );
  const heading = screen.getByRole('heading', { name: 'Opening the space…' });
  expect(icon).not.toBeNull();
  expect(heading.parentElement?.classList.contains('w-full')).toBe(true);
  expect(heading.classList.contains('text-center')).toBe(true);

  setStatus('missing');
  flush();

  expect(
    view.container.querySelector('[data-component="StateBlockIcon"]')
  ).not.toBeNull();
  const settled = screen.getByRole('heading', {
    name: "This space can't be found",
  });
  expect(settled.className).toBe(heading.className);
  expect(heading.isConnected).toBe(false);
});
