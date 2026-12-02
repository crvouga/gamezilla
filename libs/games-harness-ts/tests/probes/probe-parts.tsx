import type { GameClientPresentation } from '@libs/game-menu-client-ts/game-client';
import type { TurnGame } from '@libs/game-session-shared-ts/game-definition';
import {
  boardOnly,
  type FrameSeatCount,
  fixedPlayers,
  type GameFrame,
  lookOnlySeats,
  standingsFromWinner,
} from '@pkgs/turn-game-shared-ts/game-frame';
import {
  type GameRules,
  type GameSide,
  gameSides,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

type BoardProps = {
  readonly position: string;
  readonly interactive: boolean;
  readonly onAction: (action: string) => void;
  readonly testId: string;
};

export function buttonBoard(rules: GameRules) {
  return function Board(props: BoardProps): JSX.Element {
    return (
      <div data-testid={props.testId} data-position={props.position}>
        <For each={rules.legal(props.position)}>
          {(action) => (
            <Pressable
              type="button"
              testId={`${props.testId}-${action}`}
              disabled={!props.interactive}
              onPress={() => props.onAction(action)}
            >
              {action}
            </Pressable>
          )}
        </For>
      </div>
    );
  };
}

export function probeAutomation(rules: GameRules): TurnGame['turnAutomation'] {
  return {
    choose: (position) => rules.legal(position)[0] ?? null,
    async perform(ui, board, action) {
      await ui.get(`${board}-${action}`).tap();
    },
  };
}

export type ProbeCopy = {
  readonly name: string;
  readonly sides: Readonly<Partial<Record<GameSide, string>>>;
  readonly endings: Readonly<Record<string, string>>;
};

const SEAT_COUNTS: readonly FrameSeatCount[] = [1, 2, 3, 4, 5, 6, 7, 8];

function seatCount(count: number): FrameSeatCount {
  const seat = SEAT_COUNTS.find((candidate) => candidate === count);
  if (seat === undefined)
    throw new Error(`The probe has no seat count of ${String(count)}`);
  return seat;
}

export function probeFrame(rules: GameRules): GameFrame<JSX.Element> {
  const sides = gameSides(rules);
  return {
    drawOffers: true,
    players: fixedPlayers(seatCount(sides.length)),
    options: [],
    seats: lookOnlySeats((side) => ({
      color: seatCount(sides.indexOf(side) + 1),
    })),
    createBoard: boardOnly(buttonBoard(rules)),
    turnStatus: () => null,
    result: (_position, winner) => ({
      scoreLabel: null,
      standings: standingsFromWinner(winner, sides),
    }),
  };
}

export function probePresentation(
  rules: GameRules,
  copy: ProbeCopy
): GameClientPresentation {
  return {
    name: () => copy.name,
    canFlip: false,
    cues: () => ['move'],
    Board: buttonBoard(rules),
    frame: probeFrame(rules),
    sideLabel: (side) => {
      const label = copy.sides[side];
      if (label === undefined) throw new Error(`The probe has no ${side} side`);
      return label;
    },
    endingDescription: (reason) =>
      Object.hasOwn(copy.endings, reason) ? copy.endings[reason] : undefined,
    endingLabel: (reason) => reason,
    timeoutDrawDescription: () => 'Drawn on time.',
  };
}
