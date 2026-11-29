import { clockLeftMs } from '@libs/game-matchmaking-shared-ts/multiplayer-clock';

type ClockGame = Parameters<typeof clockLeftMs>[0];
type Pair = readonly [number, number];

/** Check the stated instant and the later live display independently. */
export function matchedClockObservation(input: {
  readonly game: ClockGame;
  readonly referenceAt: number;
  readonly expected: Pair;
  readonly shown: readonly [number | null, number | null];
  readonly readAt: Pair;
}) {
  const seconds = (side: 'white' | 'black', at: number) =>
    Math.ceil(clockLeftMs(input.game, side, at) / 1000);
  const reference = [
    seconds('white', input.referenceAt),
    seconds('black', input.referenceAt),
  ];
  const current = [
    seconds('white', input.readAt[0]),
    seconds('black', input.readAt[1]),
  ];
  return {
    reference,
    current,
    shown: input.shown,
    matches:
      reference.every((value, i) => value === input.expected[i]) &&
      current.every((value, i) => value === input.shown[i]),
  };
}
