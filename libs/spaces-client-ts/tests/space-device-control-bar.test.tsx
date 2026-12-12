import { afterEach, expect, test } from 'bun:test';
import { SpaceControlSession } from '@libs/spaces-client-ts/space-device-control-bar';
import { disconnectedGuests } from '@libs/spaces-client-ts/use-space-device-control';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  SpaceSessionStatusProvider,
  SpaceShell,
} from '@pkgs/space-ui-client-ts/space-shell';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

test('only a missing last connection counts, and a missing host invalidates the roster', () => {
  const host = { id: 'host', clientId: 'phone' };
  const guest = { id: 'guest', clientId: 'laptop' };
  const seats = ['host', 'guest', 'me'];
  expect(
    disconnectedGuests(
      [host, guest, { ...guest, clientId: 'tablet' }],
      seats,
      'host',
      'me'
    )
  ).toEqual([]);
  expect(disconnectedGuests([host, guest], seats, 'host', 'me')).toEqual([]);
  expect(disconnectedGuests([host], seats, 'host', 'me')).toEqual(['guest']);
  expect(disconnectedGuests([], seats, 'host', 'me')).toEqual([]);
  expect(disconnectedGuests([host], ['me'], 'host', 'me')).toEqual([]);
});

function renderGuestSession() {
  const time = createHarnessClock();
  const [online, setOnline] = createSignal(true);
  const [hostOffline, setHostOffline] = createSignal(false);
  const [checking, setChecking] = createSignal(false);
  const [following, setFollowing] = createSignal(false);
  renderWithI18n(() => (
    <ClockProvider {...time}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SpaceControlSession
          runsRoom={false}
          hostName="Alice"
          online={online()}
          following={following()}
          checking={checking()}
          hostOffline={hostOffline()}
          onTakeControl={() => {}}
        >
          <SpaceShell
            spaceName="Game"
            onMembers={() => {}}
            onBack={() => {}}
            onLeave={() => {}}
          >
            <button type="button">Move</button>
          </SpaceShell>
        </SpaceControlSession>
      </ThemeProvider>
    </ClockProvider>
  ));
  const disabled = () => screen.getByText('Move').closest('fieldset')?.disabled;
  return { disabled, setOnline, setHostOffline, setChecking, setFollowing };
}

test('sync checks leave the stage in place and an offline host gets reserved room', () => {
  const { setChecking, setHostOffline } = renderGuestSession();
  const reserved = () =>
    document.querySelector('[data-component="ToastStackReserve"]');
  setChecking(true);
  flush();
  expect(screen.getByText(/Waiting for the space to sync/)).toBeTruthy();
  expect(reserved()).toBeNull();
  setChecking(false);
  setHostOffline(true);
  flush();
  expect(screen.getByText(/Alice is offline/)).toBeTruthy();
  expect(reserved()).not.toBeNull();
});

test('a guest cannot play while disconnected, checking the host or spectating', () => {
  const { disabled, setOnline, setHostOffline, setChecking, setFollowing } =
    renderGuestSession();
  expect(disabled()).toBe(false);
  setChecking(true);
  flush();
  expect(disabled()).toBe(true);
  setChecking(false);
  setHostOffline(true);
  flush();
  expect(screen.getByText(/Alice is offline/)).toBeTruthy();
  expect(disabled()).toBe(true);
  setHostOffline(false);
  setOnline(false);
  flush();
  expect(screen.getByText('Offline')).toBeTruthy();
  expect(disabled()).toBe(true);
  setOnline(true);
  flush();
  expect(screen.getByText('Reconnected to the space.')).toBeTruthy();
  expect(disabled()).toBe(false);
  setFollowing(true);
  flush();
  expect(screen.getByText('Control moved to another device.')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'People in this space' })
  ).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Leave space' }).hasAttribute('disabled')
  ).toBe(true);
  expect(disabled()).toBe(true);
  setHostOffline(true);
  flush();
  expect(
    screen.getByRole('button', { name: 'Leave space' }).hasAttribute('disabled')
  ).toBe(false);
  expect(
    screen
      .getByRole('button', { name: 'Take over on this device' })
      .hasAttribute('disabled')
  ).toBe(true);
});

test.each([390, 1440])(
  'the follower has an explicit handoff and cannot take control offline at %ipx',
  (width) => {
    const time = createHarnessClock();
    const [online, setOnline] = createSignal(true);
    const [following, setFollowing] = createSignal(true);
    let claims = 0;
    renderWithI18n(() => (
      <ClockProvider {...time}>
        <ThemeProvider fixedLayout={{ width, height: 844 }}>
          <SpaceControlSession
            online={online()}
            following={following()}
            onTakeControl={() => {
              claims++;
            }}
          >
            <SpaceShell spaceName="Game" onMembers={() => {}} onBack={() => {}}>
              <button type="button">Move</button>
            </SpaceShell>
          </SpaceControlSession>
        </ThemeProvider>
      </ClockProvider>
    ));
    expect(
      screen
        .getByTestId('space-device-control-status')
        .getAttribute('data-control')
    ).toBe('following');
    fireEvent.click(
      screen.getByRole('button', { name: 'Take over on this device' })
    );
    expect(claims).toBe(1);
    setOnline(false);
    flush();
    expect(
      screen
        .getByTestId('space-device-control-status')
        .getAttribute('data-control')
    ).toBe('offline');
    expect(
      screen
        .getByRole('button', { name: 'Take over on this device' })
        .hasAttribute('disabled')
    ).toBe(true);
    setOnline(true);
    setFollowing(false);
    flush();
    expect(
      screen
        .getByTestId('space-device-control-status')
        .getAttribute('data-control')
    ).toBe('controlling');
    expect(
      screen.queryByRole('button', { name: 'Take over on this device' })
    ).toBeNull();
    expect(screen.getByTestId('space-device-control-status').textContent).toBe(
      ''
    );
  }
);

test('mirrored game status remains readable while game buttons are disabled', () => {
  const time = createHarnessClock();
  const [following, setFollowing] = createSignal(true);
  renderWithI18n(() => (
    <ClockProvider {...time}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SpaceSessionStatusProvider readOnly={following()} content={null}>
          <SpaceShell spaceName="Game" onBack={() => {}}>
            <p role="status">Alice has three points</p>
            <button type="button">Make a move</button>
          </SpaceShell>
        </SpaceSessionStatusProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  expect(screen.getByRole('status').textContent).toBe('Alice has three points');
  expect(screen.getByRole('main').hasAttribute('inert')).toBe(false);
  expect(
    screen.getByRole('button', { name: 'Make a move' }).closest('fieldset')
      ?.disabled
  ).toBe(true);
  setFollowing(false);
  flush();
  expect(
    screen.getByRole('button', { name: 'Make a move' }).closest('fieldset')
      ?.disabled
  ).toBe(false);
});

// regression: spectator-back-looks-pressable
test('Back is disabled for a spectator instead of silently doing nothing', () => {
  const time = createHarnessClock();
  const [following, setFollowing] = createSignal(true);
  let pressed = 0;
  renderWithI18n(() => (
    <ClockProvider {...time}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SpaceSessionStatusProvider readOnly={following()} content={null}>
          <SpaceShell
            spaceName="Game"
            backLabel="Back to Connect Four"
            backDisabled={following()}
            onBack={() => {
              pressed += 1;
            }}
          >
            <p>Board</p>
          </SpaceShell>
        </SpaceSessionStatusProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  const back = () =>
    screen.getByRole('button', { name: 'Back to Connect Four' });
  expect(back().hasAttribute('disabled')).toBe(true);
  fireEvent.click(back());
  expect(pressed).toBe(0);
  setFollowing(false);
  flush();
  expect(back().hasAttribute('disabled')).toBe(false);
  fireEvent.click(back());
  expect(pressed).toBe(1);
});

// regression: space-session-toast-stuck-forever
test('the disconnected-guests notice can be closed, and a paused session keeps its reason on screen', () => {
  const time = createHarnessClock();
  const [hostOffline, setHostOffline] = createSignal(false);
  renderWithI18n(() => (
    <ClockProvider {...time}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SpaceControlSession
          runsRoom
          online
          following={false}
          hostOffline={hostOffline()}
          offlineGuests="AgriculturalYak231"
          onTakeControl={() => {}}
        >
          <SpaceShell spaceName="Game" onBack={() => {}}>
            <button type="button">Move</button>
          </SpaceShell>
        </SpaceControlSession>
      </ThemeProvider>
    </ClockProvider>
  ));
  expect(screen.getByText(/Disconnected: AgriculturalYak231/)).toBeTruthy();
  expect(screen.queryByTestId('toast-dismiss')).not.toBeNull();
  setHostOffline(true);
  flush();
  expect(screen.queryByTestId('toast-dismiss')).toBeNull();
  setHostOffline(false);
  flush();
  fireEvent.click(screen.getByTestId('toast-dismiss'));
  expect(screen.queryByText(/Disconnected: AgriculturalYak231/)).toBeNull();
});
