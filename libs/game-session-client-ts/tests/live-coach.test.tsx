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
  CoachRemark,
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

type Opinions = {
  readonly remarks?: Readonly<Record<string, readonly CoachRemark[]>>;
  readonly dangers?: readonly CoachRemark[];
  readonly grades?: Readonly<Record<string, MoveGrade>>;
};

function remark(line: string, over: Partial<CoachRemark> = {}): CoachRemark {
  return {
    topic: line,
    tone: 'guide',
    mood: 'calm',
    minimumTurns: 0,
    lines: [line],
    ...over,
  };
}

function slip(line: string, over: Partial<CoachRemark> = {}): CoachRemark {
  return remark(line, {
    tone: 'critique',
    mood: 'concerned',
    minimumTurns: 1,
    ...over,
  });
}

function coachFixture(opinions: Opinions) {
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
            grade: opinions.grades?.[move.label] ?? 'good',
            firstSeatShare: 0.5,
            score: '0.0',
            accuracy: 100,
            better: null,
            message: '',
            mood: 'calm',
            remarks: opinions.remarks?.[move.label] ?? [],
          };
        },
      };
    },
    suggest: () => ({
      action: 'best',
      label: 'BEST',
      steps: ['look for it', 'look here', 'play this'],
    }),
    greet: () => remark('hello', { mood: 'pleased' }),
    watch: () => opinions.dangers ?? [],
    outlook: () => remark('bring your pieces out'),
    reading: () => ({ message: 'reading', mood: 'thinking' }),
    recap: () => ({ message: 'the story', mood: 'pleased' }),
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
  opinions: Opinions = {},
  withCoach = true
) {
  const { coach, asked } = coachFixture(opinions);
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
  const { coach: _unused, ...uncoached } = presentationWith(coach);
  renderWithI18n(() => (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      <TurnGamesProvider
        rules={games}
        presentations={[withCoach ? presentationWith(coach) : uncoached]}
      >
        <Probe />
      </TurnGamesProvider>
    </ClockProvider>
  ));
  flush();
  for (let tick = 0; tick < 8; tick += 1) await Promise.resolve();
  flush();
  return {
    asked: () => asked,
    line: () => present(shown(), 'the coach').line,
    coach: () => present(shown(), 'the coach'),
    shown: () => shown(),
    pointed: () => pointed(),
    play: (...moves: readonly string[]) => {
      setCurrent(botGame(moves));
      flush();
      for (const ms of [1000, 10, 10, 10]) harness.clock.advance(ms);
      flush();
    },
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

const QUIET = 'bring your pieces out';

describe('the coach in a game against a bot', () => {
  test('greets, then settles into what to aim for, shown without being announced', async () => {
    const live = await coached(botGame([]));
    expect(live.line()).toMatchObject({ message: 'hello', mood: 'pleased' });
    live.to(botGame(['a']));
    expect(live.line().message).toBe('hello');
    live.settle();
    expect(live.line()).toMatchObject({ message: QUIET, hushed: true });
    expect(live.line().move).toBeUndefined();
  });

  test('speaks up for a move that matters, until the next move is made', async () => {
    const live = await coached(botGame([]), {
      remarks: { C: [slip('that loses the knight', { tone: 'guide' })] },
      grades: { C: 'mistake' },
    });
    live.play('a', 'b', 'c');
    expect(live.line()).toMatchObject({
      message: 'that loses the knight',
      mood: 'concerned',
      move: { label: 'C', grade: 'mistake' },
    });
    live.play('a', 'b', 'c', 'd');
    expect(live.line().message).toBe('that loses the knight');
    live.play('a', 'b', 'c', 'd', 'e', 'f', 'g');
    expect(live.line().message).toBe(QUIET);
  });

  test('has something kind to say about the answer to a slip, once a game', async () => {
    const live = await coached(botGame([]), {
      remarks: { A: [slip('one')], E: [slip('two')] },
      grades: { A: 'mistake', E: 'mistake' },
    });
    live.play('a');
    live.play('a', 'b', 'c');
    expect(live.line()).toMatchObject({ mood: 'pleased' });
    expect(live.line().message).toContain('Back on track');
    live.play('a', 'b', 'c', 'd', 'e');
    expect(live.line().message).toBe('two');
    live.play('a', 'b', 'c', 'd', 'e', 'f', 'g');
    expect(live.line().message).toBe(QUIET);
  });

  test('a danger on the board is said before anything else', async () => {
    const live = await coached(botGame(['a']), {
      dangers: [remark('mind your queen', { mood: 'alarmed' })],
      remarks: { B: [remark('they slipped', { minimumTurns: 1 })] },
    });
    live.play('a', 'b');
    expect(live.line()).toMatchObject({
      message: 'mind your queen',
      mood: 'alarmed',
    });
  });
});

describe('a game against a bot whose game has no coach of its own', () => {
  test('still has a coach at the table, who says whose move it is and offers no hint', async () => {
    const live = await coached(botGame([]), {}, false);
    expect(live.coach()).toMatchObject({
      hintable: false,
      canHint: false,
      line: { message: 'Your move.', mood: 'calm' },
    });
    live.to({ ...botGame(['a']), turn: 'black' });
    expect(live.line()).toMatchObject({ mood: 'thinking' });
    expect(live.asked()).toHaveLength(0);
  });

  test('is absent between people', async () => {
    const live = await coached(
      {
        ...botGame([]),
        mode: 'vs-human',
        black: { kind: 'person', person: 'bob' },
      },
      {},
      false
    );
    expect(live.shown()).toBeNull();
  });
});

describe('asking the coach in a game against a bot', () => {
  test('a hint leads up to the move a step at a time, and is gone with the position', async () => {
    const live = await coached(botGame(['a', 'b']));
    const steps: string[] = [];
    for (const _step of [1, 2, 3]) {
      expect(live.pointed()).toBeNull();
      expect(live.coach().canHint).toBe(true);
      live.coach().onHint();
      flush();
      steps.push(live.line().message);
    }
    expect(steps).toEqual(['look for it', 'look here', 'play this']);
    expect(live.pointed()).toBe('best');
    expect(live.coach().canHint).toBe(false);
    live.to(botGame(['a', 'b', 'c']));
    expect(live.pointed()).toBeNull();
  });

  test('finding the move from a hint is noticed', async () => {
    const live = await coached(botGame(['a', 'b']));
    live.settle();
    live.coach().onHint();
    flush();
    live.play('a', 'b', 'best');
    expect(live.line().message).toContain('You found it');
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
