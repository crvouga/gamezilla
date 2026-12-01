import { afterEach, expect, test } from 'bun:test';
import {
  CONNECTION_LOSS_SETTLE_MS,
  createSettledConnectionLoss,
} from '@libs/game-session-client-ts/settled-connection-loss';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { cleanup } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function Reading(props: { readonly lost: () => boolean }): JSX.Element {
  const settled = createSettledConnectionLoss(props.lost);
  return <p data-testid="reading">{settled() ? 'lost' : 'live'}</p>;
}

function mountLoss(initial: boolean) {
  const time = createHarnessClock();
  const [lost, writeLost] = createSignal(initial);
  const view = renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <Reading lost={lost} />
    </ClockProvider>
  ));
  const setLost = (next: boolean): void => {
    writeLost(next);
    flush();
  };
  const reading = (): string | null | undefined =>
    view.container.querySelector('[data-testid="reading"]')?.textContent;
  return { time, setLost, reading };
}

// regression: in-game-reconnecting-flashes-on-blips
test('a connection that returns within the settle time never reads as lost', () => {
  const view = mountLoss(false);
  view.setLost(true);
  view.time.clock.advance(CONNECTION_LOSS_SETTLE_MS - 1);
  expect(view.reading()).toBe('live');
  view.setLost(false);
  view.time.clock.advance(CONNECTION_LOSS_SETTLE_MS * 2);
  expect(view.reading()).toBe('live');
});

// regression: in-game-reconnecting-flashes-on-blips
test('a game that is still connecting does not say it is reconnecting', () => {
  const view = mountLoss(true);
  expect(view.reading()).toBe('live');
  view.time.clock.advance(CONNECTION_LOSS_SETTLE_MS - 1);
  expect(view.reading()).toBe('live');
  view.setLost(false);
  view.time.clock.advance(CONNECTION_LOSS_SETTLE_MS);
  expect(view.reading()).toBe('live');
});

test('a loss that lasts is reported once the settle time passes and clears at once', () => {
  const view = mountLoss(false);
  view.setLost(true);
  view.time.clock.advance(CONNECTION_LOSS_SETTLE_MS);
  expect(view.reading()).toBe('lost');
  view.setLost(false);
  expect(view.reading()).toBe('live');
  view.setLost(true);
  expect(view.reading()).toBe('live');
});
