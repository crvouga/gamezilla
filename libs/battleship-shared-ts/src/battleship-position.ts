import {
  actionMode,
  type BattleMode,
  hasPowers,
  isPower,
  keepsTurn,
  type Power,
  type Round,
  roundCells,
} from './battleship-rounds';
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
  readonly roundSize?: number;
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
  readonly mode?: BattleMode;
  readonly lastMover?: BattleshipSide;
  readonly spent?: Readonly<Record<BattleshipSide, readonly Power[]>>;
  readonly actions: readonly string[];
  readonly shots: Readonly<Record<BattleshipSide, readonly Shot[]>>;
  readonly turn: BattleshipSide;
  readonly winner: BattleshipSide | null;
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
export function parseRound(
  action: string
): { round: Round; shots: readonly Shot[] } | null {
  const mode = actionMode(action);
  if (mode === 'classic') {
    const shot = parseShotAction(action);
    return shot ? { round: 'single', shots: [shot] } : null;
  }
  const [, round, body, ...extra] = action.split('/');
  if (
    !body ||
    extra.length ||
    !round ||
    (round !== 'single' && !isPower(round))
  )
    return null;
  const shots: Shot[] = [];
  for (const token of body.split('+')) {
    const shot = parseShotAction(token);
    if (!shot) return null;
    shots.push(shot);
  }
  return { round, shots };
}
export function roundLabel(action: string): string {
  const { round, shots } = present(parseRound(action), 'resolved round');
  const label = shots.map(shotLabel).join(' · ');
  return round === 'single' ? label : `${round} · ${label}`;
}
export function strongestShot(action: string): Shot | null {
  const shots = parseRound(action)?.shots;
  return (
    shots?.find((shot) => shot.outcome === 'sunk') ??
    shots?.find((shot) => shot.outcome === 'hit') ??
    shots?.[0] ??
    null
  );
}
function emptyBattle(mode: BattleMode): BattleshipPosition {
  return {
    actions: [],
    shots: { white: [], black: [] },
    turn: 'white',
    winner: null,
    ...(mode === 'classic' ? {} : { mode, spent: { white: [], black: [] } }),
  };
}
export function replayBattleship(
  actions: readonly string[],
  mode: BattleMode = actionMode(actions[0] ?? '')
): BattleshipPosition | null {
  if (actions.length > MAX_ACTIONS) return null;
  let battle = emptyBattle(mode);
  for (const action of actions) {
    const next = stepBattleship(battle, action);
    if (!next) return null;
    battle = next;
  }
  return battle;
}
function positionPrefix(mode: BattleMode): string {
  return mode === 'classic' ? BATTLESHIP_PREFIX : `bs:2:${mode}:`;
}
function positionMode(position: string): BattleMode | null {
  if (position.startsWith(BATTLESHIP_PREFIX)) return 'classic';
  for (const mode of ['streak', 'arcade', 'combo'] as const)
    if (position.startsWith(positionPrefix(mode))) return mode;
  return null;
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

export function availableRound(
  battle: BattleshipPosition,
  round: Round
): boolean {
  return (
    round === 'single' ||
    (hasPowers(battle.mode) && !battle.spent?.[battle.turn].includes(round))
  );
}

function validateRound(prev: BattleshipPosition, action: string) {
  const parsed = parseRound(action);
  const anchor = parsed?.shots[0];
  if (!parsed || !anchor || !availableRound(prev, parsed.round)) return null;
  const prior = prev.shots[prev.turn];
  const { round, shots } = parsed;
  const expected =
    round === 'single'
      ? [anchor.cell]
      : roundCells(round, anchor.cell, new Set(prior.map((shot) => shot.cell)));
  return resolveVolley(prior, expected, shots, round);
}
function resolveVolley(
  prior: readonly Shot[],
  expected: readonly string[],
  shots: readonly Shot[],
  round: Round
) {
  const volley = [...prior];
  let won = false;
  let hit = false;
  for (const [index, shot] of shots.entries()) {
    if (won || shot.cell !== expected[index]) return null;
    const status = stepConsistent(volley, shot);
    if (!status.ok) return null;
    won = status.won;
    hit ||= shot.outcome !== 'miss';
    volley.push(
      shots.length > 1 && index === shots.length - 1
        ? { ...shot, roundSize: shots.length }
        : shot
    );
  }
  if (!won && shots.length !== expected.length) return null;
  return { volley, hit, won, round };
}
function updateInventory(prev: BattleshipPosition, round: Round) {
  if (!prev.spent) return {};
  const mover = prev.turn;
  const spent =
    round === 'single'
      ? prev.spent
      : { ...prev.spent, [mover]: [...prev.spent[mover], round] };
  return { lastMover: mover, spent };
}
function stepBattleship(
  prev: BattleshipPosition,
  action: string
): BattleshipPosition | null {
  const mode = prev.mode ?? 'classic';
  if (
    prev.winner !== null ||
    action.length > 256 ||
    actionMode(action) !== mode
  )
    return null;
  const result = validateRound(prev, action);
  if (!result) return null;
  const { round, volley, hit, won } = result;
  const mover = prev.turn;
  return {
    ...prev,
    actions: [...prev.actions, action],
    shots: { ...prev.shots, [mover]: volley },
    turn: keepsTurn(mode) && hit && !won ? mover : otherSide(mover),
    winner: won ? mover : null,
    ...updateInventory(prev, round),
  };
}
function cachePosition(
  position: string,
  battle: BattleshipPosition
): BattleshipPosition {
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
  const mode = positionMode(position);
  if (!mode || position.length > MAX_ACTIONS * 257 + 20) return null;
  const prefix = positionPrefix(mode);
  const body = position.slice(prefix.length);
  if (body.startsWith(',')) return null;
  const split = position.lastIndexOf(',');
  const prev = READ_POSITIONS.get(
    split === -1 ? prefix : position.slice(0, split)
  );
  const battle =
    body === ''
      ? emptyBattle(mode)
      : prev
        ? stepBattleship(prev, split === -1 ? body : position.slice(split + 1))
        : replayBattleship(body.split(','), mode);
  return battle === null ? null : cachePosition(position, battle);
}
export function decodeBattleshipPosition(position: string): BattleshipPosition {
  const battle = readBattleshipPosition(position);
  if (battle === null) throw new Error('Invalid Battleship position');
  return battle;
}
export function encodeBattleshipPosition(
  actions: readonly string[],
  mode: BattleMode = actionMode(actions[0] ?? '')
): string {
  return positionPrefix(mode) + actions.join(',');
}
export function untargetedCells(battle: BattleshipPosition): readonly string[] {
  if (battle.winner !== null) return [];
  const targeted = new Set(battle.shots[battle.turn].map((shot) => shot.cell));
  return CELLS.filter((cell) => !targeted.has(cell));
}
