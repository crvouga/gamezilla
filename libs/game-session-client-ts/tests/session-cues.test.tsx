import { expect, test } from 'bun:test';
import { useGameSessionReview } from '@libs/game-session-client-ts/use-game-session-review';
import {
  sessionEnding,
  sessionMoment,
} from '@libs/game-session-client-ts/use-session-cues';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import {
  type GameCueMoment,
  IDLE_MOMENT,
} from '@pkgs/turn-game-client-ts/game-cue-moments';
import { GameCuePortProvider } from '@pkgs/turn-game-client-ts/game-cue-port';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useGameCues } from '@pkgs/turn-game-client-ts/use-game-cues';
import type { GameCue, GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import { boardOnly, fixedPlayers } from '@pkgs/turn-game-shared-ts/game-frame';
import type {
  GameArrival,
  GamePresentation,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, flush } from 'solid-js';

const started: GameSession = {
  ...newGameSession({ id: 'g1', creator: 'alice', position: 'fixture:0' }),
  status: 'active',
  black: { kind: 'person', person: 'bob' },
};

const finished = (outcome: string): GameSession => ({
  ...started,
  status: 'completed',
  outcome,
});

test.each([
  ['white wins by capture', 'white', 'win'],
  ['white wins by capture', 'black', 'lose'],
  ['white wins by resignation', 'black', 'resign'],
  ['white wins by resignation', 'white', 'win'],
  ['white wins on time', 'black', 'time-expired'],
  ['draw', 'white', 'draw'],
  ['draw', null, 'game-end'],
  ['white wins by capture', null, 'game-end'],
] as const)('%s ends as %s for %s', (outcome, side, expected) => {
  expect(sessionEnding(finished(outcome), side)).toBe(expected);
});

test('a game still being played has no ending', () => {
  expect(sessionEnding(started, 'white')).toBeNull();
});

const facts = {
  game: started,
  side: 'white',
  simulationPosition: null,
  drawToAnswer: false,
  opponentAway: false,
  watchers: 0,
} as const;

test('a session with no game is the idle moment', () => {
  expect(sessionMoment({ ...facts, game: null })).toEqual(IDLE_MOMENT);
});

test("the viewer's turn, the turn of the other seat and a watcher's view are told apart", () => {
  expect(sessionMoment(facts).viewerToMove).toBe(true);
  expect(sessionMoment({ ...facts, side: 'black' }).viewerToMove).toBe(false);
  const watching = sessionMoment({ ...facts, side: null });
  expect(watching.watching).toBe(true);
  expect(watching.viewerToMove).toBeNull();
});

test('a game played against oneself has no turns to announce', () => {
  const local = { ...started, black: { kind: 'local', person: '' } } as const;
  expect(sessionMoment({ ...facts, game: local }).viewerToMove).toBeNull();
});

test('a running simulation is the position, and it has no last action nor turns', () => {
  const moment = sessionMoment({ ...facts, simulationPosition: 'live:7' });
  expect(moment.position).toBe('live:7');
  expect(moment.action).toBeNull();
  expect(moment.viewerToMove).toBeNull();
});

test('the last move of the game is the action that reached its position', () => {
  const moved = {
    ...started,
    moves: [{ uci: 'a', san: 'A' }],
    fen: 'fixture:1',
  };
  const moment = sessionMoment({ ...facts, game: moved });
  expect(moment.action).toBe('a');
  expect(moment.position).toBe('fixture:1');
});

const fixtureRules: GameRules = {
  id: 'fixture',
  recognizes: (position) => position.startsWith('fixture:'),
  initial: () => 'fixture:0',
  play: () => null,
  replay: () => 'fixture:0',
  legal: () => [],
  canWin: () => true,
  moves: () => [],
};

const turns = createTurnGames([{ rules: fixtureRules, capabilities: {} }]);

function presentationWith(cues: GameCues): GamePresentation<JSX.Element> {
  return {
    id: 'fixture',
    name: () => 'Fixture',
    canFlip: true,
    Board: () => null,
    sideLabel: (side) => side,
    endingDescription: (reason) => reason,
    endingLabel: (reason) => reason,
    cues,
    frame: {
      drawOffers: true,
      players: fixedPlayers(2),
      options: [],
      seats: {
        look: () => ({ color: 1, mark: 'Pawn' }),
        stat: () => null,
        facts: () => [],
        out: () => false,
      },
      createBoard: boardOnly(() => null),
      turnStatus: () => null,
      result: () => ({ scoreLabel: null, standings: [] }),
    },
  };
}

test('the last move stays in review until returning to live play', () => {
  const game = { ...started, moves: [{ uci: 'a', san: 'A' }] };
  const mounted: ReturnType<typeof useGameSessionReview>[] = [];
  function Review(): JSX.Element {
    const [current] = createSignal(game);
    const [games] = createSignal({
      current: game,
      history: [],
      elsewhere: null,
    });
    mounted.push(useGameSessionReview({ current, games }));
    return null;
  }
  render(() => (
    <TurnGamesProvider
      rules={turns}
      presentations={[presentationWith(() => [])]}
    >
      <Review />
    </TurnGamesProvider>
  ));
  const review = mounted[0];
  if (!review) throw new Error('Review did not mount');
  expect(review.live()).toBe(true);
  review.setReviewing(true);
  flush();
  expect(review.live()).toBe(false);
  review.seek(1);
  flush();
  expect(review.live()).toBe(false);
  review.seek(0);
  flush();
  expect(review.live()).toBe(false);
  review.seek(1);
  flush();
  expect(review.live()).toBe(false);
  review.returnLive();
  flush();
  expect(review.live()).toBe(false);
  review.setReviewing(false);
  flush();
  expect(review.live()).toBe(true);
});

function listening(cues: GameCues) {
  const heard: GameCue[] = [];
  const arrivals: (GameArrival | null)[] = [];
  const [moment, setMoment] = createSignal<GameCueMoment>(IDLE_MOMENT);
  function Listener(): JSX.Element {
    const arrival = useGameCues(moment);
    createEffect(arrival, (now) => {
      arrivals.push(now);
    });
    return null;
  }
  render(() => (
    <GameCuePortProvider port={{ play: (cue) => heard.push(cue) }}>
      <TurnGamesProvider rules={turns} presentations={[presentationWith(cues)]}>
        <Listener />
      </TurnGamesProvider>
    </GameCuePortProvider>
  ));
  return {
    heard,
    arrivals,
    show: (next: GameCueMoment) => {
      setMoment(next);
      flush();
    },
  };
}

test('the framework plays what the game declares for a move, then the lifecycle cues', () => {
  const listener = listening(({ mover }) =>
    mover === 'opponent' ? ['capture'] : ['move']
  );
  const playing: GameCueMoment = {
    ...IDLE_MOMENT,
    gameId: 'g1',
    phase: 'playing',
    position: 'fixture:0',
    viewerToMove: false,
  };
  listener.show(playing);
  expect(listener.heard).toEqual([]);
  listener.show({ ...playing, position: 'fixture:1', viewerToMove: true });
  expect(listener.heard).toEqual(['capture', 'your-turn']);
  listener.show({
    ...playing,
    position: 'fixture:2',
    viewerToMove: false,
    phase: 'over',
    ending: 'win',
  });
  expect(listener.heard).toEqual(['capture', 'your-turn', 'move', 'win']);
});

test('the move that ends the game is handed on, from the position before it, to the board that replaces the live one', () => {
  const listener = listening(() => ['move']);
  const playing: GameCueMoment = {
    ...IDLE_MOMENT,
    gameId: 'g1',
    phase: 'playing',
    position: 'fixture:0',
    viewerToMove: true,
  };
  listener.show(playing);
  listener.show({ ...playing, position: 'fixture:1', viewerToMove: false });
  expect(listener.arrivals.at(-1)).toBeNull();
  listener.show({
    ...playing,
    position: 'fixture:2',
    phase: 'over',
    ending: 'win',
  });
  expect(listener.arrivals.at(-1)).toEqual({
    before: 'fixture:1',
    after: 'fixture:2',
  });
});
