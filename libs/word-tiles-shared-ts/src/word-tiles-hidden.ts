import { present } from '@pkgs/assert-root-shared-ts/present';
import { RULESET } from './word-tiles-ruleset';
import { TILE_COUNT, TILES } from './word-tiles-tiles';

export type RandomState = readonly [number, number, number, number];

export type HiddenState = {
  readonly bag: readonly number[];
  readonly racks: readonly (readonly number[])[];
  readonly board: readonly number[];
  readonly rng: RandomState;
};

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

export function nextRandom(state: RandomState): {
  readonly value: number;
  readonly state: RandomState;
} {
  let [a, b, c, d] = state;
  const result = Math.imul(rotl(Math.imul(b, 5) >>> 0, 7), 9) >>> 0;
  const t = (b << 9) >>> 0;
  c = (c ^ a) >>> 0;
  d = (d ^ b) >>> 0;
  b = (b ^ c) >>> 0;
  a = (a ^ d) >>> 0;
  c = (c ^ t) >>> 0;
  d = rotl(d, 11);
  return { value: result / 4_294_967_296, state: [a, b, c, d] };
}

export function shuffled(
  ids: readonly number[],
  state: RandomState
): { readonly ids: readonly number[]; readonly state: RandomState } {
  const out = [...ids];
  let rng = state;
  for (let i = out.length - 1; i > 0; i--) {
    const step = nextRandom(rng);
    rng = step.state;
    const j = Math.floor(step.value * (i + 1));
    [out[i], out[j]] = [present(out[j], 'out[j]'), present(out[i], 'out[i]')];
  }
  return { ids: out, state: rng };
}

export function seedFrom(random: () => number): RandomState {
  const word = () => Math.floor(random() * 4_294_967_296) >>> 0;
  const seed: [number, number, number, number] = [
    word(),
    word(),
    word(),
    word(),
  ];
  if (seed.every((w) => w === 0)) seed[3] = 1;
  return seed;
}

export function dealHidden(seats: number, seed: RandomState): HiddenState {
  const { ids, state } = shuffled(
    TILES.map((tile) => tile.id),
    seed
  );
  const racks: number[][] = [];
  for (let seat = 0; seat < seats; seat++)
    racks.push(
      ids.slice(seat * RULESET.rackSize, (seat + 1) * RULESET.rackSize)
    );
  return {
    bag: ids.slice(seats * RULESET.rackSize),
    racks,
    board: [],
    rng: state,
  };
}

export function handOf(hidden: HiddenState, seat: number): string {
  return (hidden.racks[seat] ?? []).join(',');
}

export function parseHand(hand: string): readonly number[] | null {
  if (hand === '') return [];
  const ids = hand.split(',');
  if (ids.length > RULESET.rackSize || !ids.every((id) => /^\d{1,2}$/.test(id)))
    return null;
  const parsed = ids.map(Number);
  return parsed.every((id) => id < TILE_COUNT) &&
    new Set(parsed).size === parsed.length
    ? parsed
    : null;
}

export function encodeHidden(hidden: HiddenState): string {
  return JSON.stringify({
    v: 1,
    bag: hidden.bag,
    racks: hidden.racks,
    board: hidden.board,
    rng: hidden.rng,
  });
}

function ids(value: unknown): value is readonly number[] {
  return (
    Array.isArray(value) &&
    value.every(
      (id: unknown) =>
        typeof id === 'number' &&
        Number.isInteger(id) &&
        id >= 0 &&
        id < TILE_COUNT
    )
  );
}

function validState(value: unknown): value is RandomState {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every(
      (w: unknown) =>
        typeof w === 'number' &&
        Number.isInteger(w) &&
        w >= 0 &&
        w <= 0xffffffff
    ) &&
    value.some((w) => w !== 0)
  );
}

export function conserves(hidden: HiddenState): boolean {
  const all = [...hidden.bag, ...hidden.racks.flat(), ...hidden.board];
  return all.length === TILE_COUNT && new Set(all).size === TILE_COUNT;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function parseRecord(text: string): Readonly<Record<string, unknown>> | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  return isRecord(raw) ? raw : null;
}

function isRack(value: unknown): value is readonly number[] {
  return ids(value) && value.length <= RULESET.rackSize;
}

function racksOf(
  value: unknown,
  seats: number
): readonly (readonly number[])[] | null {
  if (!Array.isArray(value) || value.length !== seats) return null;
  const racks: readonly unknown[] = value;
  return racks.every(isRack) ? racks : null;
}

export function decodeHidden(text: string, seats: number): HiddenState | null {
  const raw = parseRecord(text);
  if (raw === null) return null;
  const { v, bag, racks, board, rng } = raw;
  if (v !== 1 || !ids(bag) || !ids(board)) return null;
  const rackList = racksOf(racks, seats);
  if (rackList === null || !validState(rng)) return null;
  const hidden: HiddenState = { bag, racks: rackList, board, rng };
  return conserves(hidden) ? hidden : null;
}

export function drawInto(
  hidden: HiddenState,
  seat: number,
  count: number
): HiddenState {
  const drawn = hidden.bag.slice(0, count);
  return {
    ...hidden,
    bag: hidden.bag.slice(drawn.length),
    racks: hidden.racks.map((rack, s) =>
      s === seat ? [...rack, ...drawn] : rack
    ),
  };
}

export function takeFromRack(
  hidden: HiddenState,
  seat: number,
  tiles: readonly number[]
): HiddenState {
  const removed = new Set(tiles);
  return {
    ...hidden,
    racks: hidden.racks.map((rack, s) =>
      s === seat ? rack.filter((id) => !removed.has(id)) : rack
    ),
  };
}

export function exchangeTiles(
  hidden: HiddenState,
  seat: number,
  tiles: readonly number[]
): HiddenState {
  const drawn = drawInto(takeFromRack(hidden, seat, tiles), seat, tiles.length);
  const bag = shuffled([...drawn.bag, ...tiles], drawn.rng);
  return { ...drawn, bag: bag.ids, rng: bag.state };
}
