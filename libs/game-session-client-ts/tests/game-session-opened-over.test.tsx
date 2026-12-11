import { afterEach, expect, test } from 'bun:test';
import { createOpenedPlace } from '@libs/game-session-client-ts/game-session-opened-over';
import { GAME_SESSION_PLACES } from '@libs/game-session-client-ts/game-session-places';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import type { GameScreenArrival } from '@libs/spaces-client-ts/use-game-screen';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import { cleanup } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function session(id: string, status: GameSession['status']): GameSession {
  return {
    ...newGameSession({ id, creator: 'alice', position: 'initial' }),
    status,
  };
}

function Opened(props: {
  readonly current: () => GameSession | null;
  readonly arrival: GameScreenArrival;
}): JSX.Element {
  const navigation = useScreenPlace(
    GAME_SESSION_PLACES,
    () => props.current()?.status ?? 'none'
  );
  const place = createOpenedPlace(
    navigation.place,
    props.current,
    () => props.arrival
  );
  return <output data-testid="place">{place().screen}</output>;
}

function mount(
  first: GameSession | null,
  arrival: GameScreenArrival = 'chosen'
) {
  const [current, setCurrent] = createSignal<GameSession | null>(first);
  const view = renderWithI18n(() => (
    <Opened current={current} arrival={arrival} />
  ));
  return {
    show: (next: GameSession | null): void => {
      setCurrent(next);
      flush();
    },
    place: (): string | null | undefined =>
      view.container.querySelector('[data-testid="place"]')?.textContent,
  };
}

// regression: play-bots-opens-finished-game
test('opening Play Bots on a game already cancelled shows the entry, not its result', () => {
  expect(mount(session('old', 'cancelled')).place()).toBe('home');
});

// regression: play-bots-opens-finished-game
test('opening Play Bots on a game already completed shows the entry', () => {
  expect(mount(session('old', 'completed')).place()).toBe('home');
});

// regression: play-bots-opens-finished-game
test('a finished game that loads after opening still shows the entry', () => {
  const view = mount(null);
  expect(view.place()).toBe('home');
  view.show(session('old', 'cancelled'));
  expect(view.place()).toBe('home');
});

test('reopening the app on a finished game shows its result', () => {
  expect(mount(session('old', 'completed'), 'restored').place()).toBe('result');
});

test('a game that ends while it is open shows its result', () => {
  const view = mount(session('live', 'active'));
  expect(view.place()).toBe('stage');
  view.show(session('live', 'completed'));
  expect(view.place()).toBe('result');
});

test('a game under way when opened is shown', () => {
  expect(mount(session('live', 'active')).place()).toBe('stage');
  expect(mount(session('new', 'configuring')).place()).toBe('setup');
});

test('a new game after an old result follows that game', () => {
  const view = mount(session('old', 'cancelled'));
  view.show(session('next', 'configuring'));
  expect(view.place()).toBe('setup');
  view.show(session('next', 'active'));
  view.show(session('next', 'cancelled'));
  expect(view.place()).toBe('result');
});
