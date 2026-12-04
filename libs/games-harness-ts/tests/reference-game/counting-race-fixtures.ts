import type { GameFixtures } from '@libs/game-session-harness-ts/harness-game';
import type {
  KnownPuzzles,
  PuzzleFixture,
} from '@libs/game-session-harness-ts/known-puzzles';
import { extraPuzzleRating } from '@libs/game-session-harness-ts/known-puzzles';
import type { PuzzleRecord } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { CAPABILITIES } from './counting-race-game';
import { FINISH } from './counting-race-track';

function racePuzzle(
  id: string,
  position: string,
  line: readonly string[],
  rating: number
): PuzzleRecord {
  return {
    id: `counting-race/${id}`,
    position,
    line,
    rating,
    ratingDeviation: 80,
    popularity: 90,
    plays: 10,
    themes: ['short'],
  };
}

const AUTHOR_STEPS = [
  { action: 'advance', by: 1, verb: 'step' },
  { action: 'leap', by: 2, verb: 'leap to' },
  { action: 'hop', by: 3, verb: 'hop to' },
] as const;
type AuthorStep = (typeof AUTHOR_STEPS)[number];

function moreRacePuzzle(
  n: number,
  start: RaceStart,
  steps: readonly AuthorStep[],
  wrong: AuthorStep
): PuzzleFixture {
  let count = start.count;
  const labels = steps.map((step) => {
    count += step.by;
    return `${step.verb} ${String(count)}`;
  });
  const solverSide = start.mover === 'w' ? 'black' : 'white';
  const line = steps.map((step) => step.action);
  const second = steps[3];
  return {
    record: racePuzzle(
      `more-${String(n)}`,
      `race:${String(start.count)}${start.mover}`,
      line,
      extraPuzzleRating(n)
    ),
    solverSide,
    solution: line.filter((_, index) => index % 2 === 1),
    labels,
    wrongMove: { at: 1, action: wrong.action },
    refusedMove: { at: 1, action: 'retreat' },
    opponentMove: {
      at: 1,
      action: `${start.mover === 'w' ? 'hare' : 'tortoise'}-advance`,
    },
    ...(second !== undefined && second.action !== line[1]
      ? { transposition: { at: 1, action: second.action } }
      : {}),
  };
}

type RaceStart = { readonly count: number; readonly mover: 'w' | 'b' };
type RaceShape = { readonly start: RaceStart; readonly steps: AuthorStep[] };

function oneMoveHome(start: RaceStart, setup: AuthorStep): RaceShape[] {
  const after = start.count + setup.by;
  const win = AUTHOR_STEPS.find((step) => after + step.by === FINISH);
  return (after === 4 || after === 5) && win !== undefined
    ? [{ start, steps: [setup, win] }]
    : [];
}

function twoMovesHome(start: RaceStart, setup: AuthorStep): RaceShape[] {
  const after = start.count + setup.by;
  if (after > 3) return [];
  return AUTHOR_STEPS.flatMap((first) =>
    AUTHOR_STEPS.flatMap((reply) =>
      AUTHOR_STEPS.filter(
        (last) => after + first.by + reply.by + last.by === FINISH
      ).map((last) => ({ start, steps: [setup, first, reply, last] }))
    )
  );
}

function moreRacePuzzles(known: readonly PuzzleFixture[]): PuzzleFixture[] {
  const key = (record: PuzzleRecord) =>
    `${record.position} ${record.line.join(' ')}`;
  const taken = new Set(known.map((fixture) => key(fixture.record)));
  const starts = (['w', 'b'] as const).flatMap((mover) =>
    [0, 1, 2, 3, 4, 5].map((count) => ({ count, mover }))
  );
  const shapes = starts.flatMap((start) =>
    AUTHOR_STEPS.flatMap((setup) => [
      ...oneMoveHome(start, setup),
      ...twoMovesHome(start, setup),
    ])
  );
  return shapes
    .map(({ start, steps }, n) => {
      const line = steps.map((step) => step.action);
      const wrong =
        AUTHOR_STEPS.find(
          (step) => step.action !== line[1] && step.action !== line[3]
        ) ?? AUTHOR_STEPS[0];
      return moreRacePuzzle(n, start, steps, wrong);
    })
    .filter((fixture) => !taken.has(key(fixture.record)));
}

const KNOWN_RACE_PUZZLES: KnownPuzzles = [
  {
    record: racePuzzle(
      'leap-home',
      'race:0b',
      ['advance', 'leap', 'leap', 'leap'],
      1200
    ),
    solverSide: 'white',
    solution: ['leap', 'leap'],
    labels: ['step 1', 'leap to 3', 'leap to 5', 'leap to 7'],
    wrongMove: { at: 1, action: 'advance' },
    refusedMove: { at: 3, action: 'hop' },
    opponentMove: { at: 1, action: 'tortoise-advance' },
  },
  {
    record: racePuzzle(
      'leap-past-four',
      'race:1w',
      ['advance', 'leap', 'advance', 'leap'],
      1450
    ),
    solverSide: 'black',
    solution: ['leap', 'leap'],
    labels: ['step 2', 'leap to 4', 'step 5', 'leap to 7'],
    wrongMove: { at: 1, action: 'hop' },
    refusedMove: { at: 1, action: 'retreat' },
    opponentMove: { at: 1, action: 'hare-advance' },
  },
  {
    record: racePuzzle(
      'either-order',
      'race:2b',
      ['advance', 'advance', 'advance', 'leap'],
      1450
    ),
    solverSide: 'white',
    solution: ['advance', 'leap'],
    labels: ['step 3', 'step 4', 'step 5', 'leap to 7'],
    wrongMove: { at: 3, action: 'advance' },
    refusedMove: { at: 1, action: 'retreat' },
    opponentMove: { at: 1, action: 'tortoise-leap' },
    transposition: { at: 1, action: 'leap' },
  },
];

export const COUNTING_RACE_FIXTURES: GameFixtures<typeof CAPABILITIES> = {
  firstSideVictory: [
    'advance',
    'advance',
    'advance',
    'advance',
    'advance',
    'advance',
    'advance',
  ],
  firstSideVictoryLabels: [1, 2, 3, 4, 5, 6, 7].map((step) => `step ${step}`),
  refusedOpenings: ['retreat', ''],
  puzzles: KNOWN_RACE_PUZZLES,
  morePuzzles: moreRacePuzzles(KNOWN_RACE_PUZZLES),
};
