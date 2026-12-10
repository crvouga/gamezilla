import type { GameClient } from '@libs/game-menu-client-ts/game-client';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import type { PuzzleBoardProps } from '@libs/game-puzzle-client-ts/puzzle-client';
import type { TurnHarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  assertHarnessGame,
  sameCuesEveryMove,
} from '@libs/game-session-harness-ts/harness-game';
import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import {
  createAudioPlayer,
  createPlayFromStartHandles,
  useOptionalSoundsPreference,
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
import { COUNTING_RACE_FIXTURES } from './counting-race-fixtures';
import { FINISH } from './counting-race-track';

const ACTIONS = ['advance', 'leap', 'hop'] as const;
type RaceAction = (typeof ACTIONS)[number];
const STEP: Record<RaceAction, number> = { advance: 1, leap: 2, hop: 3 };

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

const refuse = (reason: string, detail: string) =>
  ({ ok: false, reason, detail }) as const;

function raceStepRefusal(
  played: PlayedPosition,
  action: string,
  last: boolean,
  solverSide: GameSide
): PuzzleRecordVerdict | null {
  const solved = played.winner === solverSide;
  if (played.winner !== null && !(last && solved))
    return refuse('line', `${action} ends the race early or for the setter`);
  if (last && !solved) return refuse('unsolved', 'the line never wins');
  return null;
}

function validateRaceLine(
  position: string,
  line: readonly string[],
  solverSide: GameSide
): PuzzleRecordVerdict {
  let current = position;
  for (const [index, action] of line.entries()) {
    const played = play(current, action, '');
    if (played === null) return refuse('line', `${action} is refused`);
    const refusal = raceStepRefusal(
      played,
      action,
      index === line.length - 1,
      solverSide
    );
    if (refusal !== null) return refusal;
    current = played.position;
  }
  return { ok: true };
}

function validateRacePuzzle(record: PuzzleRecord): PuzzleRecordVerdict {
  if (!/^counting-race\/[a-z0-9-]+$/.test(record.id))
    return refuse('id', `${record.id} is not a counting race puzzle id`);
  const start = parse(record.position);
  if (start === null || start.count >= FINISH)
    return refuse('position', `${record.position} is not a race under way`);
  if (record.line.length < 2 || record.line.length % 2 !== 0)
    return refuse('line', 'the line must end with a solver move');
  return validateRaceLine(record.position, record.line, other(start.mover));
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
} as const;

function useCountSounds(props: PuzzleBoardProps): void {
  const handles = createPlayFromStartHandles({
    count: createAudioPlayer(COUNTING_RACE_SOUNDS.count),
    finish: createAudioPlayer(COUNTING_RACE_SOUNDS.finish),
  });
  const preference = useOptionalSoundsPreference();
  const audible = () => props.sound !== false && preference?.muted() !== true;
  createEffect(
    () => props.position,
    (position, before) => {
      if (!untrack(audible) || position === before) return;
      handles.count.play();
      if (parse(position)?.count === FINISH) handles.finish.play();
    },
    { defer: true }
  );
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

export const CAPABILITIES = {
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
    cues: () => ['move'],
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
    themes: {
      choices: RACE_THEMES,
      label: (theme) => (theme === 'long' ? 'Long race' : 'Short race'),
    },
  },
};

export const COUNTING_RACE_GAME: TurnHarnessGame = assertHarnessGame({
  label: 'counting race',
  shared: COUNTING_RACE_SHARED,
  client: defineGameClient(COUNTING_RACE_CLIENT),
  fixtures: COUNTING_RACE_FIXTURES,
  cueExamples: sameCuesEveryMove(COUNTING_RACE_FIXTURES.firstSideVictory, [
    'move',
  ]),
  puzzleSounds: {
    [COUNTING_RACE_SOUNDS.count]: 'move',
    [COUNTING_RACE_SOUNDS.finish]: 'end',
  },
});
