import { afterEach, expect, test } from 'bun:test';
import { SpaceDeviceControlBar } from '@libs/spaces-client-ts/space-device-control-bar';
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

test('the follower has an explicit handoff and cannot take control offline', () => {
  const time = createHarnessClock();
  const [online, setOnline] = createSignal(true);
  const [following, setFollowing] = createSignal(true);
  let claims = 0;
  renderWithI18n(() => (
    <ClockProvider {...time}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SpaceDeviceControlBar
          online={online()}
          following={following()}
          devices={2}
          onTakeControl={() => {
            claims++;
          }}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  expect(
    screen
      .getByTestId('space-device-control-status')
      .getAttribute('data-control')
  ).toBe('following');
  fireEvent.click(screen.getByRole('button', { name: 'Use this device' }));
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
      .getByRole('button', { name: 'Use this device' })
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
  expect(screen.queryByRole('button', { name: 'Use this device' })).toBeNull();
  expect(screen.getByText('This device is in control.')).toBeTruthy();
});

test('mirrored game status remains readable while game buttons are disabled', () => {
  const time = createHarnessClock();
  const [following, setFollowing] = createSignal(true);
  renderWithI18n(() => (
    <ClockProvider {...time}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SpaceSessionStatusProvider readOnly={following()} content={null}>
          <SpaceShell role="host" spaceName="Game" onBack={() => {}}>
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
