import type { BattleshipSide } from '@libs/battleship-shared-ts/battleship-position';
import { battleshipRules } from '@libs/battleship-shared-ts/battleship-rules';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  GameSetups,
  PlayedPosition,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';

const LETTERS = 'abcdefghij';
export const LENGTHS: Readonly<Record<string, number>> = {
  carrier: 5,
  battleship: 4,
  cruiser: 3,
  submarine: 3,
  destroyer: 2,
};
export const CANONICAL = Object.keys(LENGTHS);
export type Point = { readonly c: number; readonly r: number };
export const point = (cell: string): Point => ({
  c: LETTERS.indexOf(present(cell[0], 'cell[0]')),
  r: Number(cell.slice(1)) - 1,
});
export const token = (p: Point): string => `${LETTERS[p.c]}${p.r + 1}`;
export const rules = battleshipRules;
export const setupRules = present(
  battleshipRules.setup,
  'battleshipRules.setup'
);

export function occupancy(setup: string): ReadonlyMap<string, string> {
  const cells = new Map<string, string>();
  for (const entry of setup.slice('fleet:'.length).split(';')) {
    const [ship, place] = entry.split('@');
    const shipName = present(ship, 'entry ship');
    const placement = present(place, 'entry placement');
    const bow = point(placement.slice(0, -1));
    const across = placement.endsWith('h');
    for (let n = 0; n < present(LENGTHS[shipName], 'LENGTHS[ship]'); n++)
      cells.set(
        token({ c: bow.c + (across ? n : 0), r: bow.r + (across ? 0 : n) }),
        shipName
      );
  }
  return cells;
}
export function spellFleet(ships: ReadonlyMap<string, readonly Point[]>) {
  const entries = CANONICAL.map((ship) => {
    const cells = [...present(ships.get(ship), 'ships.get(ship)')].sort(
      (a, b) => a.r - b.r || a.c - b.c
    );
    const across = cells.every((p) => p.r === present(cells[0], 'cells[0]').r);
    return `${ship}@${token(present(cells[0], 'cells[0]'))}${across ? 'h' : 'v'}`;
  });
  return `fleet:${entries.join(';')}`;
}
export type Transform = (p: Point) => Point;
export const TRANSFORMS: Readonly<Record<string, Transform>> = {
  transpose: (p) => ({ c: p.r, r: p.c }),
  'mirror columns': (p) => ({ c: 9 - p.c, r: p.r }),
  'mirror rows': (p) => ({ c: p.c, r: 9 - p.r }),
  'rotate half turn': (p) => ({ c: 9 - p.c, r: 9 - p.r }),
};
export function transformFleet(setup: string, transform: Transform): string {
  const ships = new Map<string, Point[]>();
  for (const [cell, ship] of occupancy(setup))
    ships.set(ship, [...(ships.get(ship) ?? []), transform(point(cell))]);
  return spellFleet(ships);
}
export const other = (side: BattleshipSide): BattleshipSide =>
  side === 'white' ? 'black' : 'white';

export type Step = {
  readonly mover: BattleshipSide;
  readonly proposal: string;
  readonly action: string;
  readonly before: string;
  readonly played: PlayedPosition;
};
export type Chooser = (
  position: string,
  mover: BattleshipSide
) => string | null;
export function seededFleets(seed: string): GameSetups {
  const rng = createSeededRng(`battleship-fleets-${seed}`);
  return {
    white: setupRules.random(rng.fork('white').random),
    black: setupRules.random(rng.fork('black').random),
  };
}
export function playOut(fleets: GameSetups, choose: Chooser, plies = 200) {
  let position = rules.initial();
  const actions: string[] = [];
  const steps: Step[] = [];
  for (let ply = 0; ply < plies; ply++) {
    const mover: BattleshipSide = ply % 2 === 0 ? 'white' : 'black';
    const proposal = choose(position, mover);
    if (proposal === null) break;
    const action = setupRules.resolve(position, proposal, fleets);
    if (action === null) throw new Error(`${proposal} was not resolved`);
    const played = rules.play(position, action, '', actions);
    if (played === null) throw new Error(`${action} was refused`);
    steps.push({ mover, proposal, action, before: position, played });
    actions.push(action);
    position = played.position;
    if (played.winner !== null) break;
  }
  return { position, actions, steps };
}
export function randomChooser(seed: string): Chooser {
  const rng = createSeededRng(`battleship-shots-${seed}`);
  return (position) => {
    const legal = rules.legal(position);
    return legal.length === 0 ? null : rng.pick(legal);
  };
}
