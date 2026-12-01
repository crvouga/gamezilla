import { afterEach, expect, test } from 'bun:test';
import type { ConnectionCause } from '@libs/app-root-client-ts/connection-cause';
import { ConnectionStatusIndicator } from '@libs/app-root-client-ts/connection-notice';
import {
  CONNECTION_SETTLE_MS,
  createSettledConnectionCause,
} from '@libs/app-root-client-ts/connection-settle';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function SettledIndicator(props: {
  readonly cause: () => ConnectionCause;
}): JSX.Element {
  const settled = createSettledConnectionCause(props.cause);
  return <ConnectionStatusIndicator cause={settled()} />;
}

function mountSettled(initial: ConnectionCause) {
  const time = createHarnessClock();
  const [cause, writeCause] = createSignal<ConnectionCause>(initial);
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SettledIndicator cause={cause} />
      </ThemeProvider>
    </ClockProvider>
  ));
  const setCause = (next: ConnectionCause): void => {
    writeCause(next);
    flush();
  };
  const shown = (): boolean =>
    view.container.querySelector(
      `[data-testid="${Handles.statusConnectionMissing}"]`
    ) !== null;
  return { time, setCause, shown };
}

// regression: connection-notice-flashes-on-blips
test('a connection that returns within the settle time never shows a notice', () => {
  const view = mountSettled('connected');
  view.setCause('unreachable');
  expect(view.shown()).toBe(false);
  view.time.clock.advance(CONNECTION_SETTLE_MS - 1);
  expect(view.shown()).toBe(false);
  view.setCause('connected');
  view.time.clock.advance(CONNECTION_SETTLE_MS * 2);
  expect(view.shown()).toBe(false);
});

// regression: connection-notice-flashes-on-blips
test('the startup probe never shows the product as out of reach', () => {
  const view = mountSettled('unreachable');
  expect(view.shown()).toBe(false);
  view.setCause('checking');
  view.time.clock.advance(CONNECTION_SETTLE_MS - 1);
  expect(view.shown()).toBe(false);
  view.setCause('connected');
  view.time.clock.advance(CONNECTION_SETTLE_MS);
  expect(view.shown()).toBe(false);
});

test('a connection that stays missing is shown once the settle time passes', () => {
  const view = mountSettled('connected');
  view.setCause('deviceOffline');
  view.time.clock.advance(CONNECTION_SETTLE_MS - 1);
  expect(view.shown()).toBe(false);
  view.time.clock.advance(1);
  expect(view.shown()).toBe(true);
});

test('probing again while missing keeps the notice and its settle clock', () => {
  const view = mountSettled('connected');
  view.setCause('unreachable');
  view.time.clock.advance(CONNECTION_SETTLE_MS - 1000);
  view.setCause('checking');
  view.time.clock.advance(1000);
  expect(view.shown()).toBe(true);
  view.setCause('unreachable');
  expect(view.shown()).toBe(true);
});

test('coming back hides the notice at once and a later loss settles again', () => {
  const view = mountSettled('connected');
  view.setCause('unreachable');
  view.time.clock.advance(CONNECTION_SETTLE_MS);
  expect(view.shown()).toBe(true);
  view.setCause('connected');
  expect(view.shown()).toBe(false);
  view.setCause('unreachable');
  expect(view.shown()).toBe(false);
  view.time.clock.advance(CONNECTION_SETTLE_MS);
  expect(view.shown()).toBe(true);
});

test('working offline is the person’s own choice and shows at once', () => {
  const view = mountSettled('connected');
  view.setCause('workingOffline');
  expect(view.shown()).toBe(true);
});
