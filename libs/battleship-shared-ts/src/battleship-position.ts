export type BattleshipSide = 'white' | 'black';

import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  CELLS,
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

function stepHitStatus(
  shots: readonly Shot[],
  shot: Shot
): { readonly ok: boolean; readonly won: boolean } {
  let hits = 0;
  let sunkCount = 0;
  let sunkLength = 0;
  for (const prior of shots) {
    if (prior.outcome === 'miss') continue;
    hits += 1;
    if (prior.ship === undefined) continue;
    if (prior.ship === shot.ship) return { ok: false, won: false };
    sunkCount += 1;
    sunkLength += shipLength(prior.ship);
  }
  const nextHits = hits + 1;
  if (nextHits > FLEET_CELL_COUNT) return { ok: false, won: false };
  const [addedSunk, addedLen] =
    shot.ship === undefined ? [0, 0] : [1, shipLength(shot.ship)];
  const nextSunkCount = sunkCount + addedSunk;
  const nextSunkLength = sunkLength + addedLen;
  if (
    nextSunkLength > nextHits ||
    (nextSunkCount === SHIP_IDS.length) !== (nextHits === FLEET_CELL_COUNT)
  ) {
    return { ok: false, won: false };
  }
  return { ok: true, won: nextSunkCount === SHIP_IDS.length };
}

function stepConsistent(
  shots: readonly Shot[],
  shot: Shot
): { readonly ok: boolean; readonly won: boolean } {
  for (const prior of shots) {
    if (prior.cell === shot.cell) return { ok: false, won: false };
  }
  if (shot.outcome === 'miss') return { ok: true, won: false };
  return stepHitStatus(shots, shot);
}

function stepBattleship(
  prev: BattleshipPosition,
  action: string
): BattleshipPosition | null {
  if (prev.winner !== null || prev.actions.length >= MAX_ACTIONS) return null;
  const shot = parseShotAction(action);
  if (shot === null) return null;
  const { ok, won } = stepConsistent(prev.shots[prev.turn], shot);
  if (!ok) return null;
  const turnShots = [...prev.shots[prev.turn], shot];
  return {
    actions: [...prev.actions, action],
    shots: {
      white: prev.turn === 'white' ? turnShots : prev.shots.white,
      black: prev.turn === 'black' ? turnShots : prev.shots.black,
    },
    turn: otherSide(prev.turn),
    winner: won ? prev.turn : null,
  };
}

function tryStepCached(
  position: string
): BattleshipPosition | null | undefined {
  if (
    !position.startsWith(BATTLESHIP_PREFIX) ||
    position.length === BATTLESHIP_PREFIX.length
  ) {
    return undefined;
  }
  const lastComma = position.lastIndexOf(',');
  const prevKey =
    lastComma === -1 ? BATTLESHIP_PREFIX : position.slice(0, lastComma);
  const prev = READ_POSITIONS.get(prevKey);
  if (prev === undefined) return undefined;
  const lastAction =
    lastComma === -1
      ? position.slice(BATTLESHIP_PREFIX.length)
      : position.slice(lastComma + 1);
  return stepBattleship(prev, lastAction);
}

function cachePosition(
  position: string,
  battle: BattleshipPosition
): BattleshipPosition {
  Object.freeze(battle.actions);
  Object.freeze(battle.shots.white);
  Object.freeze(battle.shots.black);
  Object.freeze(battle.shots);
  Object.freeze(battle);
  if (READ_POSITIONS.size === MAX_READ_POSITIONS)
    READ_POSITIONS.delete(
      present(
        READ_POSITIONS.keys().next().value,
        'READ_POSITIONS.keys().next().value'
      )
    );
  READ_POSITIONS.set(position, battle);
  return battle;
}

export function readBattleshipPosition(
  position: string
): BattleshipPosition | null {
  const known = READ_POSITIONS.get(position);
  if (known !== undefined) return known;
  const stepped = tryStepCached(position);
  if (stepped === null) return null;
  if (stepped !== undefined) return cachePosition(position, stepped);
  const actions = positionActions(position);
  const battle = actions === null ? null : replayBattleship(actions);
  return battle === null ? null : cachePosition(position, battle);
}
export function decodeBattleshipPosition(position: string): BattleshipPosition {
  const battle = readBattleshipPosition(position);
  if (battle === null) throw new Error('Invalid Battleship position');
  return battle;
}
export function encodeBattleshipPosition(actions: readonly string[]): string {
  return BATTLESHIP_PREFIX + actions.join(',');
}
export function untargetedCells(battle: BattleshipPosition): readonly string[] {
  if (battle.winner !== null) return [];
  const targeted = new Set(battle.shots[battle.turn].map((shot) => shot.cell));
  return CELLS.filter((cell) => !targeted.has(cell));
}
