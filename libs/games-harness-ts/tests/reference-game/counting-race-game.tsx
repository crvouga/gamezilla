import type { GameClient } from '@libs/game-menu-client-ts/game-client';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import type {
  PuzzleBoardProps,
  PuzzleFeedback,
} from '@libs/game-puzzle-client-ts/puzzle-client';
import type {
  GameFixtures,
  TurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import { assertHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import type {
  KnownPuzzles,
  PuzzleFixture,
} from '@libs/game-session-harness-ts/known-puzzles';
import { extraPuzzleRating } from '@libs/game-session-harness-ts/known-puzzles';
import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import {
  createAudioPlayer,
  createPlayFromStartHandles,
  useSoundsPreference,
} from '@pkgs/sounds-client-ts/solid';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import {
  boardOnly,
  fixedPlayers,
  lookOnlySeats,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import type {
  PuzzleRecord,
  PuzzleRecordVerdict,
  PuzzlesCapability,
} from '@pkgs/turn-game-shared-ts/game-puzzles';
import type {
  GameRules,
  GameSide,
  PlayedPosition,
  TurnGameCapabilities,
} from '@pkgs/turn-game-shared-ts/game-rules';
import {
  requireTwoPlayerSide,
  TWO_PLAYER_SIDES,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import type { JSX } from '@solidjs/web';
import { createEffect, For, untrack } from 'solid-js';

const FINISH = 7;
const STEP = { advance: 1, leap: 2, hop: 3 } as const;
type RaceAction = keyof typeof STEP;
const ACTIONS: readonly RaceAction[] = ['advance', 'leap', 'hop'];

const POSITION = /^race:([0-7])([wb])$/;

type Race = { readonly count: number; readonly mover: GameSide };

function parse(position: string): Race | null {
  const match = POSITION.exec(position);
  if (match === null) return null;
  return {
    count: Number(match[1]),
    mover: match[2] === 'w' ? 'white' : 'black',
  };
}

const show = (race: Race) =>
  `race:${race.count}${race.mover === 'white' ? 'w' : 'b'}`;
const other = (side: GameSide): GameSide =>
  side === 'white' ? 'black' : 'white';

function legal(position: string): readonly RaceAction[] {
  const race = parse(position);
  if (race === null || race.count >= FINISH) return [];
  return ACTIONS.filter((action) => race.count + STEP[action] <= FINISH);
}

const LABEL_VERB = { advance: 'step', leap: 'leap to', hop: 'hop to' };
const labelOf = (action: RaceAction, count: number) =>
  `${LABEL_VERB[action]} ${count}`;

function play(
  position: string,
  action: string,
  history: string
): PlayedPosition | null {
  const race = parse(position);
  const move = legal(position).find((candidate) => candidate === action);
  if (race === null || move === undefined) return null;
  const count = race.count + STEP[move];
  return {
    position: show({ count, mover: other(race.mover) }),
    history: `${history}${history === '' ? '' : ' '}${count}`,
    turn: other(race.mover),
    label: labelOf(move, count),
    winner: count === FINISH ? race.mover : null,
    reason: count === FINISH ? 'finish line' : null,
  };
}

function playedFromStart(
  actions: readonly string[]
): readonly PlayedPosition[] {
  const played: PlayedPosition[] = [];
  let position = 'race:0w';
  let history = '';
  for (const action of actions) {
    const next = play(position, action, history);
    if (next === null)
      throw new Error(`counting-race: ${action} is refused at ${position}`);
    played.push(next);
    position = next.position;
    history = next.history;
  }
  return played;
}

export const COUNTING_RACE_RULES: GameRules = {
  id: 'counting-race',
  recognizes: (position) => parse(position) !== null,
  initial: () => 'race:0w',
  play: (position, action, history) => play(position, action, history),
  replay: (actions, ply) =>
    playedFromStart(actions.slice(0, ply)).at(-1)?.position ?? 'race:0w',
  legal,
  canWin: () => true,
  moves: (_position, history) => {
    const counts = history === '' ? [] : history.split(' ').map(Number);
    return counts.map((count, ply) => {
      const from = ply === 0 ? 0 : (counts[ply - 1] ?? 0);
      const mover: GameSide = ply % 2 === 0 ? 'white' : 'black';
      const action =
        ACTIONS.find((candidate) => STEP[candidate] === count - from) ??
        'advance';
      return {
        label: labelOf(action, count),
        before: show({ count: from, mover }),
        after: show({ count, mover: other(mover) }),
      };
    });
  },
};

const advance = (position: string) =>
  legal(position).includes('advance') ? 'advance' : null;

const CELLS: readonly string[] = ['0', '1', '2', '3', '4', '5', '6', '7'];

function refuse(reason: string, detail: string): PuzzleRecordVerdict {
  return { ok: false, reason, detail };
}

function refusedRaceId(id: string): PuzzleRecordVerdict | null {
  if (/^counting-race\/[a-z0-9-]+$/.test(id)) return null;
  return refuse('id', `${id} is not a counting race puzzle id`);
}

function raceUnderWay(position: string): Race | null {
  const start = parse(position);
  return start === null || start.count >= FINISH ? null : start;
}

function refusedRaceLength(
  line: readonly string[]
): PuzzleRecordVerdict | null {
  if (line.length < 2 || line.length % 2 !== 0)
    return refuse('line', 'the line must end with a solver move');
  return null;
}

function refusedRaceLine(
  record: PuzzleRecord,
  start: Race
): PuzzleRecordVerdict | null {
  let position = record.position;
  for (const [index, action] of record.line.entries()) {
    const played = play(position, action, '');
    if (played === null) return refuse('line', `${action} is refused`);
    const last = index === record.line.length - 1;
    const solved = played.winner === other(start.mover);
    if (played.winner !== null && !(last && solved))
      return refuse('line', `${action} ends the race early or for the setter`);
    if (last && !solved) return refuse('unsolved', 'the line never wins');
    position = played.position;
  }
  return null;
}

function validateRacePuzzle(record: PuzzleRecord): PuzzleRecordVerdict {
  const idRefusal = refusedRaceId(record.id);
  if (idRefusal !== null) return idRefusal;
  const start = raceUnderWay(record.position);
  if (start === null)
    return refuse('position', `${record.position} is not a race under way`);
  return (
    refusedRaceLength(record.line) ??
    refusedRaceLine(record, start) ?? { ok: true }
  );
}

export const COUNTING_RACE_PUZZLES: PuzzlesCapability = {
  namespace: 'counting-race/',
  content: { validate: validateRacePuzzle },
  marks(position, action) {
    const race = parse(position);
    const move = legal(position).find((candidate) => candidate === action);
    if (race === null || move === undefined) return null;
    return { from: String(race.count), to: String(race.count + STEP[move]) };
  },
  isCell: (cell) => CELLS.includes(cell),
};

const COUNT_WORDS = { advance: 'one', leap: 'two', hop: 'three' } as const;

function RaceButtons(props: {
  readonly testId: string;
  readonly position: string;
  readonly interactive: boolean;
  readonly refuses: boolean;
  readonly onAction: (action: string) => void;
}): JSX.Element {
  return (
    <For each={ACTIONS}>
      {(action) => (
        <Pressable
          type="button"
          testId={`${props.testId}-${action}`}
          disabled={
            !props.interactive ||
            (props.refuses && !legal(props.position).includes(action))
          }
          onPress={() => props.onAction(action)}
        >
          Count {COUNT_WORDS[action]} from {parse(props.position)?.count}
        </Pressable>
      )}
    </For>
  );
}

function WaitingSideButtons(props: {
  readonly testId: string;
  readonly position: string;
  readonly interactive: boolean;
  readonly onAction: (action: string) => void;
}): JSX.Element {
  const waiting = () => {
    const race = parse(props.position);
    return race === null ? null : sideName(other(race.mover));
  };
  return (
    <For each={['advance', 'leap'] as const}>
      {(action) => (
        <Pressable
          type="button"
          testId={`${props.testId}-${waiting() ?? ''}-${action}`}
          disabled={!props.interactive || waiting() === null}
          onPress={() => props.onAction(`${waiting() ?? ''}-${action}`)}
        >
          {waiting()} counts {COUNT_WORDS[action]}
        </Pressable>
      )}
    </For>
  );
}

function Board(props: GameBoardProps): JSX.Element {
  return (
    <div data-testid={props.testId} data-position={props.position}>
      <RaceButtons
        testId={props.testId}
        position={props.position}
        interactive={props.interactive}
        refuses
        onAction={props.onAction}
      />
    </div>
  );
}

function markOf(marks: PuzzleBoardProps['marks'], cell: string): string {
  if (marks.wrong === cell) return 'wrong';
  if (marks.hint === cell) return 'hint';
  if (marks.solution?.to === cell || marks.solution?.from === cell)
    return 'solution';
  return '';
}

export const COUNTING_RACE_SOUNDS = {
  count: soundAssetUrls['gameplay.move'],
  finish: soundAssetUrls['gameplay.victory'],
  rightCount: soundAssetUrls['gameplay.checkpoint'],
  wrongCount: soundAssetUrls['gameplay.invalidMove'],
} as const;

function useCountSounds(props: PuzzleBoardProps): void {
  const handles = createPlayFromStartHandles({
    count: createAudioPlayer(COUNTING_RACE_SOUNDS.count),
    finish: createAudioPlayer(COUNTING_RACE_SOUNDS.finish),
  });
  createEffect(
    () => props.position,
    (position, before) => {
      if (!untrack(() => props.sound) || position === before) return;
      handles.count.play();
      if (parse(position)?.count === FINISH) handles.finish.play();
    },
    { defer: true }
  );
}

function useRaceFeedback(): PuzzleFeedback {
  const preference = useSoundsPreference();
  const handles = createPlayFromStartHandles({
    right: createAudioPlayer(COUNTING_RACE_SOUNDS.rightCount),
    wrong: createAudioPlayer(COUNTING_RACE_SOUNDS.wrongCount),
  });
  const play = (cue: 'right' | 'wrong') => {
    if (!preference.muted()) handles[cue].play();
  };
  return {
    onCorrectMove: () => play('right'),
    onWrongMove: () => play('wrong'),
    onSolved: () => {},
    onRatingComplete: () => {},
  };
}

function PuzzleBoard(props: PuzzleBoardProps): JSX.Element {
  useCountSounds(props);
  const interactive = () => props.interactive && props.mode === 'play';
  return (
    <div data-testid={props.testId} data-position={props.position}>
      <ol>
        <For each={CELLS}>
          {(cell) => (
            <li data-cell={cell} data-mark={markOf(props.marks, cell)}>
              {cell}
            </li>
          )}
        </For>
      </ol>
      <RaceButtons
        testId={props.testId}
        position={props.position}
        interactive={interactive()}
        refuses={false}
        onAction={props.onAction}
      />
      <WaitingSideButtons
        testId={props.testId}
        position={props.position}
        interactive={interactive()}
        onAction={props.onAction}
      />
    </div>
  );
}

const sideLabel = (side: GameSide) =>
  requireTwoPlayerSide(side) === 'white' ? 'Hare' : 'Tortoise';
const sideName = (side: GameSide) => sideLabel(side).toLowerCase();

const CAPABILITIES = {
  'vs-human': {},
  'vs-bot': { bots: { difficulties: ['easy'], choose: advance } },
  history: { record: (position: string) => position },
  puzzles: COUNTING_RACE_PUZZLES,
} satisfies TurnGameCapabilities;

export const COUNTING_RACE_TURN_GAME: TurnGame<typeof CAPABILITIES> = {
  rules: COUNTING_RACE_RULES,
  capabilities: CAPABILITIES,
  turnAutomation: {
    choose: advance,
    async perform(ui, board, action) {
      await ui.get(`${board}-${action}`).tap();
    },
  },
};

export const COUNTING_RACE_SHARED = defineGame(COUNTING_RACE_TURN_GAME);

const RACE_THEMES = ['short', 'long'] as const satisfies readonly string[];

export const COUNTING_RACE_CLIENT: GameClient<typeof COUNTING_RACE_SHARED> = {
  shared: COUNTING_RACE_SHARED,
  title: 'Counting race',
  caption: 'Count to seven first',
  tile: 'paths',
  subtitle: () => 'Take turns counting on.',
  presentation: {
    canFlip: false,
    name: () => 'Counting race',
    Board,
    sideLabel,
    frame: {
      drawOffers: true,
      players: fixedPlayers(2),
      options: [],
      seats: lookOnlySeats((side) => ({ color: side === 'white' ? 1 : 2 })),
      createBoard: boardOnly(Board),
      turnStatus: () => null,
      result: (_position, winner) => ({
        scoreLabel: null,
        standings: standingsFromWinner(winner, TWO_PLAYER_SIDES),
      }),
    },
    endingDescription: (reason) =>
      reason === 'finish line' ? 'First to seven.' : undefined,
    timeoutDrawDescription: () => 'Drawn on time.',
    endingLabel: () => 'finish line',
  },
  puzzles: {
    Board: PuzzleBoard,
    useFeedback: useRaceFeedback,
    themes: {
      choices: RACE_THEMES,
      label: (theme) => (theme === 'long' ? 'Long race' : 'Short race'),
    },
  },
};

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

export const COUNTING_RACE_GAME: TurnHarnessGame = assertHarnessGame({
  label: 'counting race',
  shared: COUNTING_RACE_SHARED,
  client: defineGameClient(COUNTING_RACE_CLIENT),
  fixtures: COUNTING_RACE_FIXTURES,
  puzzleSounds: {
    [COUNTING_RACE_SOUNDS.count]: 'move',
    [COUNTING_RACE_SOUNDS.finish]: 'end',
    [COUNTING_RACE_SOUNDS.rightCount]: 'correct move',
    [COUNTING_RACE_SOUNDS.wrongCount]: 'wrong move',
  },
});
