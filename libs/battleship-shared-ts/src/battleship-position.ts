export type BattleshipSide = 'white' | 'black';

import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  CELLS,
  cellIndex,
  cellLabel,
  FLEET_CELL_COUNT,
  SHIP_IDS,
  type ShipId,
  shipLength,
} from './battleship-board';

export const BATTLESHIP_PREFIX = 'bs:1:';
export const BATTLESHIP_REASON = 'fleet sunk';
const MAX_ACTIONS = 2 * CELLS.length;
export type ShotOutcome = 'miss' | 'hit' | 'sunk';
export type Shot = {
  readonly cell: string;
  readonly outcome: ShotOutcome;
  readonly ship?: ShipId;
};
const SHOTS = new Map<string, Shot>(
  CELLS.flatMap((cell) => {
    const shots: Shot[] = [
      { cell, outcome: 'miss' },
      { cell, outcome: 'hit' },
      ...SHIP_IDS.map((ship): Shot => ({ cell, outcome: 'sunk', ship })),
    ];
    return shots.map((shot): [string, Shot] => [
      shotAction(shot),
      Object.freeze(shot),
    ]);
  })
);
export type BattleshipPosition = {
  readonly actions: readonly string[];
  readonly shots: Readonly<Record<BattleshipSide, readonly Shot[]>>;
  readonly turn: BattleshipSide;
  readonly winner: BattleshipSide | null;
};
type Volley = {
  readonly shots: Shot[];
  readonly targeted: Set<string>;
  hits: number;
  readonly sunk: Set<ShipId>;
  sunkLength: number;
};

export function otherSide(side: BattleshipSide): BattleshipSide {
  return side === 'white' ? 'black' : 'white';
}
export function parseShotAction(action: string): Shot | null {
  return SHOTS.get(action) ?? null;
}
export function shotAction(shot: Shot): string {
  return shot.outcome === 'sunk'
    ? `${shot.cell}:sunk:${shot.ship}`
    : `${shot.cell}:${shot.outcome}`;
}
export function shotLabel(shot: Shot): string {
  return `${cellLabel(shot.cell)} ${shot.outcome}`;
}
function emptyVolley(): Volley {
  return {
    shots: [],
    targeted: new Set(),
    hits: 0,
    sunk: new Set(),
    sunkLength: 0,
  };
}
function consistent(volley: Volley, shot: Shot): boolean {
  if (volley.targeted.has(shot.cell)) return false;
  if (shot.outcome === 'miss') return true;
  const hits = volley.hits + 1;
  if (hits > FLEET_CELL_COUNT) return false;
  const sinks = shot.ship;
  if (sinks !== undefined && volley.sunk.has(sinks)) return false;
  const sunkCount = volley.sunk.size + (sinks === undefined ? 0 : 1);
  const sunkLength =
    volley.sunkLength + (sinks === undefined ? 0 : shipLength(sinks));
  if (sunkLength > hits) return false;
  return (sunkCount === SHIP_IDS.length) === (hits === FLEET_CELL_COUNT);
}
function record(volley: Volley, shot: Shot): void {
  volley.shots.push(shot);
  volley.targeted.add(shot.cell);
  if (shot.outcome === 'miss') return;
  volley.hits += 1;
  if (shot.ship === undefined) return;
  volley.sunk.add(shot.ship);
  volley.sunkLength += shipLength(shot.ship);
}
type Replayed = {
  readonly volleys: Readonly<Record<BattleshipSide, Volley>>;
  readonly winner: BattleshipSide | null;
};
function replayVolleys(actions: readonly string[]): Replayed | null {
  if (actions.length > MAX_ACTIONS) return null;
  const volleys = { white: emptyVolley(), black: emptyVolley() };
  let winner: BattleshipSide | null = null;
  for (const [ply, action] of actions.entries()) {
    const shot = parseShotAction(action);
    const attacker: BattleshipSide = ply % 2 === 0 ? 'white' : 'black';
    const volley = volleys[attacker];
    if (winner !== null || shot === null || !consistent(volley, shot))
      return null;
    record(volley, shot);
    if (volley.sunk.size === SHIP_IDS.length) winner = attacker;
  }
  return { volleys, winner };
}
export function replayBattleship(
  actions: readonly string[]
): BattleshipPosition | null {
  const replayed = replayVolleys(actions);
  if (replayed === null) return null;
  return {
    actions: [...actions],
    shots: {
      white: replayed.volleys.white.shots,
      black: replayed.volleys.black.shots,
    },
    turn: actions.length % 2 === 0 ? 'white' : 'black',
    winner: replayed.winner,
  };
}
function positionActions(position: string): readonly string[] | null {
  if (!position.startsWith(BATTLESHIP_PREFIX)) return null;
  const body = position.slice(BATTLESHIP_PREFIX.length);
  return body === '' ? [] : body.split(',');
}
const READ_POSITIONS = new Map<string, BattleshipPosition>();
const MAX_READ_POSITIONS = 256;

type VolleySummary = {
  readonly hits: number;
  readonly sunkCount: number;
  readonly sunkLength: number;
};
function summarizeVolley(
  prevShots: readonly Shot[],
  shot: Shot
): VolleySummary | null {
  let hits = 0;
  let sunkCount = 0;
  let sunkLength = 0;
  for (const prev of prevShots) {
    if (prev.cell === shot.cell) return null;
    if (prev.outcome === 'miss') continue;
    hits += 1;
    if (prev.ship !== undefined) {
      if (shot.ship === prev.ship) return null;
      sunkCount += 1;
      sunkLength += shipLength(prev.ship);
    }
  }
  return { hits, sunkCount, sunkLength };
}
function checkNextShot(
  prevShots: readonly Shot[],
  shot: Shot
): { readonly ok: boolean; readonly sunkAll: boolean } {
  const summary = summarizeVolley(prevShots, shot);
  if (summary === null) return { ok: false, sunkAll: false };
  if (shot.outcome === 'miss') return { ok: true, sunkAll: false };
  const nextHits = summary.hits + 1;
  if (nextHits > FLEET_CELL_COUNT) return { ok: false, sunkAll: false };
  const nextSunkCount = summary.sunkCount + (shot.ship === undefined ? 0 : 1);
  const nextSunkLength =
    summary.sunkLength + (shot.ship === undefined ? 0 : shipLength(shot.ship));
  if (nextSunkLength > nextHits) return { ok: false, sunkAll: false };
  const sunkAll = nextSunkCount === SHIP_IDS.length;
  return { ok: sunkAll === (nextHits === FLEET_CELL_COUNT), sunkAll };
}
function cachePosition(
  encoded: string,
  battle: BattleshipPosition
): BattleshipPosition {
  if (READ_POSITIONS.size === MAX_READ_POSITIONS)
    READ_POSITIONS.delete(
      present(
        READ_POSITIONS.keys().next().value,
        'READ_POSITIONS.keys().next().value'
      )
    );
  READ_POSITIONS.set(encoded, battle);
  return battle;
}
export function advanceBattleship(
  battle: BattleshipPosition,
  action: string,
  encoded?: string
): BattleshipPosition | null {
  if (battle.winner !== null || battle.actions.length >= MAX_ACTIONS)
    return null;
  const shot = parseShotAction(action);
  if (shot === null) return null;
  const attacker = battle.turn;
  const prevShots = battle.shots[attacker];
  const check = checkNextShot(prevShots, shot);
  if (!check.ok) return null;
  const nextShots = [...prevShots, shot];
  const actions = [...battle.actions, action];
  const next: BattleshipPosition = {
    actions,
    shots:
      attacker === 'white'
        ? { white: nextShots, black: battle.shots.black }
        : { white: battle.shots.white, black: nextShots },
    turn: otherSide(attacker),
    winner: check.sunkAll ? attacker : null,
  };
  return cachePosition(encoded ?? encodeBattleshipPosition(actions), next);
}
export function readBattleshipPosition(
  position: string
): BattleshipPosition | null {
  const known = READ_POSITIONS.get(position);
  if (known !== undefined) return known;
  const actions = positionActions(position);
  const battle = actions === null ? null : replayBattleship(actions);
  if (battle === null) return null;
  return cachePosition(position, battle);
}
export function decodeBattleshipPosition(position: string): BattleshipPosition {
  const battle = readBattleshipPosition(position);
  if (battle === null) throw new Error('Invalid Battleship position');
  return battle;
}
export function encodeBattleshipPosition(actions: readonly string[]): string {
  return BATTLESHIP_PREFIX + actions.join(',');
}
const UNTARGETED_CACHE = new WeakMap<BattleshipPosition, readonly string[]>();
const TARGETED_SCRATCH = new Uint8Array(CELLS.length);
export function untargetedCells(battle: BattleshipPosition): readonly string[] {
  if (battle.winner !== null) return [];
  const cached = UNTARGETED_CACHE.get(battle);
  if (cached !== undefined) return cached;
  TARGETED_SCRATCH.fill(0);
  const shots = battle.shots[battle.turn];
  for (const shot of shots) {
    const idx = cellIndex(shot.cell);
    if (idx !== null) TARGETED_SCRATCH[idx] = 1;
  }
  const result: string[] = [];
  for (let idx = 0; idx < CELLS.length; idx++)
    if (TARGETED_SCRATCH[idx] === 0)
      result.push(present(CELLS[idx], 'CELLS[idx]'));
  UNTARGETED_CACHE.set(battle, result);
  return result;
}
