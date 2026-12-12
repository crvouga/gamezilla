import { afterEach, expect, test } from 'bun:test';
import {
  MULTIPLAYER_PLACES,
  multiplayerStageOf,
} from '@libs/game-matchmaking-client-ts/multiplayer-places';
import { useShownMultiplayerGame } from '@libs/game-matchmaking-client-ts/use-multiplayer-data';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { GameScreenHistory } from '@libs/spaces-client-ts/game-screen-history';
import {
  SpaceOpenRoomsStoreProvider,
  useSpaceOpenRooms,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import { cleanup, render } from '@solidjs/testing-library';
import { createSignal, flush, Show } from 'solid-js';
import { MATCH } from './multiplayer-presentation-fixture';

afterEach(cleanup);

const FINISHED: MultiplayerGame = {
  ...MATCH,
  outcome: 'white',
  reason: 'resignation',
};

function homeOf(game: MultiplayerGame | null): string {
  const stage = multiplayerStageOf({
    denied: false,
    loading: false,
    game:
      game === null
        ? null
        : { ongoing: game.outcome === 'ongoing', awaitingSetups: false },
    searching: false,
    mayFind: true,
  });
  return MULTIPLAYER_PLACES.home[stage].screen;
}

function mountSpace(initial: MultiplayerGame) {
  const [game, setGame] = createSignal<MultiplayerGame | null>(initial);
  const [inMode, setInMode] = createSignal(false);
  let history: GameScreenHistory | undefined;
  const away = (): string => 'not in the mode';
  let place = away;
  function Mode() {
    const shown = useShownMultiplayerGame(game);
    place = () => homeOf(shown());
    return <p>{place()}</p>;
  }
  function Space() {
    history = useSpaceOpenRooms().history;
    return (
      <Show when={inMode()}>
        <Mode />
      </Show>
    );
  }
  render(() => (
    <SpaceOpenRoomsStoreProvider>
      <Space />
    </SpaceOpenRoomsStoreProvider>
  ));
  const show = (screen: string, open: boolean) => {
    history?.visit('', 'fixture', screen);
    setInMode(open);
    flush();
  };
  return {
    enter: () => {
      show('matchmaking', true);
      return place();
    },
    leave: () => {
      show('choices', false);
      place = away;
    },
    play: (next: MultiplayerGame) => {
      setGame(next);
      flush();
      return place();
    },
  };
}

test('coming back after a finished game opens on the setup', () => {
  const space = mountSpace(FINISHED);
  expect(space.enter()).toBe('home');
  space.leave();
  expect(space.enter()).toBe('home');
});

test('a game that finishes in the mode shows its result until the person leaves', () => {
  const space = mountSpace(MATCH);
  expect(space.enter()).toBe('stage');
  expect(space.play(FINISHED)).toBe('result');
  space.leave();
  expect(space.enter()).toBe('home');
});

test('a game left going is still shown, and how it ended once it ends meanwhile', () => {
  const space = mountSpace(MATCH);
  expect(space.enter()).toBe('stage');
  space.leave();
  expect(space.enter()).toBe('stage');
  space.leave();
  expect(space.play(FINISHED)).toBe('not in the mode');
  expect(space.enter()).toBe('result');
  space.leave();
  expect(space.enter()).toBe('home');
});
