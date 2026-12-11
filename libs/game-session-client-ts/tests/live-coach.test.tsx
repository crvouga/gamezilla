import { afterEach, describe, expect, test } from 'bun:test';
import type { FrameCoach } from '@libs/game-session-client-ts/game-frame-view-types';
import type { GameSessionFrameModel } from '@libs/game-session-client-ts/use-game-session-screen';
import { useLiveCoach } from '@libs/game-session-client-ts/use-live-coach';
import {
  type GameSession,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import type {
  GameCoach,
  MoveGrade,
  ReviewRequest,
} from '@pkgs/turn-game-shared-ts/game-coach';
import { boardOnly, fixedPlayers } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { cleanup } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, flush } from 'solid-js';

afterEach(cleanup);

const rules: GameRules = {
  id: 'fixture',
  recognizes: () => true,
  initial: () => 'fixture:0',
  play: () => null,
  replay: () => 'fixture:0',
  legal: () => [],
  canWin: () => true,
  moves: (_position, _history, actions) =>
    actions.map((action, index) => ({
      action,
      label: action.toUpperCase(),
      before: `fixture:${index}`,
      after: `fixture:${index + 1}`,
    })),
};

function coachFixture(grade: MoveGrade, warning: string | null) {
  const asked: ReviewRequest[] = [];
  const coach: GameCoach = {
    review: (request) => {
      asked.push(request);
      let ply = request.from ?? 0;
      return {
        total: request.moves.length,
        think: () => true,
        next: () => {
          const move = request.moves[ply];
          if (move === undefined) return null;
          ply += 1;
          return {
            ply,
            side: ply % 2 === 1 ? 'white' : 'black',
            label: move.label,
            grade,
            firstSeatShare: 0.5,
            score: '0.0',
            accuracy: 100,
            better: null,
            comment: `about ${move.label}`,
          };
        },
      };
    },
    suggest: () => ({
      action: 'best',
      label: 'BEST',
      nudge: 'look here',
      reason: 'play this',
    }),
    warn: () => warning,
  };
  return { coach, asked };
}

function presentationWith(coach: GameCoach): GamePresentation<JSX.Element> {
  return {
    id: 'fixture',
    name: () => 'Fixture',
    coach: async () => coach,
    canFlip: true,
    Board: () => null,
    sideLabel: (side) => side,
    endingDescription: (reason) => reason,
    endingLabel: (reason) => reason,
    cues: () => [],
    frame: {
      drawOffers: false,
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

function botGame(moves: readonly string[]): GameSession {
  return {
    ...newGameSession({ id: 'g1', creator: 'alice', position: 'fixture:0' }),
    mode: 'vs-bot',
    status: 'active',
    black: { kind: 'bot', person: '' },
    turn: moves.length % 2 === 0 ? 'white' : 'black',
    fen: `fixture:${moves.length}`,
    moves: moves.map((uci) => ({ uci, san: uci.toUpperCase() })),
  };
}

async function coached(
  initial: GameSession,
  options: { readonly grade?: MoveGrade; readonly warning?: string } = {}
) {
  const { coach, asked } = coachFixture(
    options.grade ?? 'good',
    options.warning ?? null
  );
  const harness = createHarnessClock();
  const [current, setCurrent] = createSignal(initial);
  const model: Pick<GameSessionFrameModel, 'current' | 'mySide'> = {
    current,
    mySide: () => 'white',
  };
  let shown: Accessor<FrameCoach | null> = () => null;
  let pointed = (): string | null => null;
  function Probe(): JSX.Element {
    const live = useLiveCoach(model);
    shown = live.coach;
    pointed = live.pointed;
    return null;
  }
  const games = createTurnGames([{ rules, capabilities: {} }]);
  renderWithI18n(() => (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      <TurnGamesProvider
        rules={games}
        presentations={[presentationWith(coach)]}
      >
        <Probe />
      </TurnGamesProvider>
    </ClockProvider>
  ));
  flush();
  for (let tick = 0; tick < 8; tick += 1) await Promise.resolve();
  flush();
  return {
    asked,
    line: () => present(shown(), 'the coach').line,
    coach: () => present(shown(), 'the coach'),
    shown: () => shown(),
    pointed: () => pointed(),
    to: (game: GameSession) => {
      setCurrent(game);
      flush();
    },
    settle: () => {
      for (const ms of [1000, 10, 10, 10]) harness.clock.advance(ms);
      flush();
    },
  };
}

describe('the coach in a game against a bot', () => {
  test("greets before the first move, then says what it thought of the viewer's last one", async () => {
    const live = await coached(botGame([]));
    expect(live.line().message).toContain('Good luck');
    live.to(botGame(['a']));
    expect(live.line().thinking).toBe(true);
    live.settle();
    expect(live.line().message).toBe('about A');
    live.to(botGame(['a', 'b']));
    expect(live.line().message).toBe('about A');
    expect(live.asked).toHaveLength(1);
    live.to(botGame(['a', 'b', 'c']));
    live.settle();
    expect(live.line().message).toBe('about C');
  });

  test('a hint first points, then shows the move, and is gone with the position', async () => {
    const live = await coached(botGame(['a', 'b']));
    live.settle();
    live.coach().onHint();
    flush();
    expect(live.line().message).toBe('look here');
    expect(live.pointed()).toBeNull();
    live.coach().onHint();
    flush();
    expect(live.line().message).toBe('play this');
    expect(live.pointed()).toBe('best');
    expect(live.coach().canHint).toBe(false);
    live.to(botGame(['a', 'b', 'c']));
    expect(live.pointed()).toBeNull();
  });

  test('a danger is said over praise, and never over a slip', async () => {
    const praised = await coached(botGame(['a', 'b']), { warning: 'careful' });
    praised.settle();
    expect(praised.line().message).toBe('careful');
    const slipped = await coached(botGame(['a', 'b']), {
      warning: 'careful',
      grade: 'blunder',
    });
    slipped.settle();
    expect(slipped.line().message).toBe('about A');
  });

  test('a hidden coach stays hidden until a hint is asked for', async () => {
    const live = await coached(botGame(['a', 'b']));
    live.coach().onToggle();
    flush();
    expect(live.coach().on).toBe(false);
    live.coach().onHint();
    flush();
    expect(live.coach().on).toBe(true);
    expect(live.line().message).toBe('look here');
  });

  test('a game between people has no coach', async () => {
    const live = await coached({
      ...botGame(['a']),
      mode: 'vs-human',
      black: { kind: 'person', person: 'bob' },
    });
    expect(live.shown()).toBeNull();
  });
});
