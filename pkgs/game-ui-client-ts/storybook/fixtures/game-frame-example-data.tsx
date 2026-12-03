import type { GameSeatLook } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import {
  AVATAR_SEAT_COLORS,
  Avatar,
  type AvatarKind,
  type AvatarSizeName,
} from '@pkgs/ui-root-client-ts/avatar';
import type { JSX } from '@solidjs/web';

export type ExampleSeat = {
  id: string;
  name: string;
  kind: AvatarKind;
  look: GameSeatLook;
  score: string;
};

const MARKS = ['●', '◆', '▲', '■', '★', '✚', 'X', 'O'] as const;

const PEOPLE: readonly { name: string; kind: AvatarKind }[] = [
  { name: 'Erin', kind: 'person' },
  { name: 'Stockfish', kind: 'bot' },
  { name: 'Guest 4821', kind: 'guest' },
  { name: 'Open seat', kind: 'emptySeat' },
  { name: 'Maximilian Featherstonehaugh', kind: 'person' },
  { name: 'Robin', kind: 'person' },
  { name: 'Pebble', kind: 'bot' },
  { name: 'Alexandria Montgomery-Smith', kind: 'person' },
];

function seatAt(
  person: { name: string; kind: AvatarKind },
  index: number
): ExampleSeat {
  return {
    id: `seat-${index + 1}`,
    name: person.name,
    kind: person.kind,
    look: { color: AVATAR_SEAT_COLORS[index] ?? 'player1', mark: MARKS[index] },
    score: String(40 - index * 5),
  };
}

export function exampleSeats(count: number): readonly ExampleSeat[] {
  return PEOPLE.slice(0, count).map(seatAt);
}

export function exampleSeat(index: number): ExampleSeat {
  return seatAt(PEOPLE[index] ?? { name: 'Erin', kind: 'person' }, index);
}

export function exampleAvatar(
  seat: ExampleSeat,
  size: AvatarSizeName
): JSX.Element {
  return <Avatar kind={seat.kind} alt={seat.name} size={size} />;
}
