import { expect, test } from 'bun:test';
import { pongCodec } from '@libs/pong-shared-ts/pong-codec';
import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import {
  type PongState,
  parsePongInput,
} from '@libs/pong-shared-ts/pong-state';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { referencePongCodec, referencePongInput } from './pong-codec-reference';
import { pongSimulation } from './pong-fixture';

const config = pongConfig({ targetScore: 3 });
const codec = pongCodec(config);
const reference = referencePongCodec(config);

function playedStates(): PongState[] {
  const simulation = pongSimulation('equivalence', config);
  const states: PongState[] = [simulation.current()];
  for (let tick = 1; tick <= 600; tick++) {
    simulation.enqueue({
      playerId: tick % 2 === 0 ? 'left' : 'right',
      sequence: tick,
      tick: tick + 1,
      value: { kind: 'target', target: (tick % 7) / 6 },
    });
    simulation.advanceTicks(1);
    if (tick % 15 === 0) states.push(simulation.current());
  }
  return states;
}

const PATHS = [
  [],
  ['targetScore'],
  ['phase'],
  ['countdown'],
  ['servingToward'],
  ['paddles'],
  ['paddles', 'left'],
  ['paddles', 'left', 'y'],
  ['paddles', 'right', 'input'],
  ['paddles', 'right', 'input', 'target'],
  ['paddles', 'left', 'input', 'direction'],
  ['paddles', 'left', 'inputTick'],
  ['ball'],
  ['ball', 'x'],
  ['ball', 'y'],
  ['ball', 'vx'],
  ['ball', 'vy'],
  ['score', 'left'],
  ['score', 'right'],
  ['winner'],
  ['feedback', 'points'],
  ['feedback', 'serves'],
  ['feedback', 'walls'],
] as const;

const extra = Symbol('extra key');
const CONSTANTS: readonly unknown[] = [
  extra,
  undefined,
  null,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  -1,
  0,
  0.5,
  1,
  2,
  3,
  99,
  100,
  180,
  181,
  1.5,
  2 ** 53,
  'left',
  'right',
  'playing',
  'countdown',
  'completed',
  'direction',
  'target',
  [],
  {},
  { kind: 'direction', direction: 1 },
  { kind: 'target', target: 1.2 },
  { kind: 'target', target: 1.0000001 },
  -0.0000001,
  1.0000001,
  9.9,
  10,
  71.9,
  72,
  728,
  728.1,
  -10,
  -10.1,
  790,
  790.1,
  1210,
  1210.1,
  179,
];
const odd = fc.oneof(
  fc.constantFrom(...CONSTANTS),
  fc.double({ min: -50, max: 1300, noNaN: true }),
  fc.integer({ min: -5, max: 200 })
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function mutate(state: PongState, path: readonly string[], value: unknown) {
  const copy: Record<string, unknown> = structuredClone(state);
  if (path.length === 0) return value === extra ? { ...copy, extra: 1 } : copy;
  let parent = copy;
  for (const key of path.slice(0, -1)) {
    const next = parent[key];
    if (!isRecord(next)) return copy;
    parent = next;
  }
  const last = path[path.length - 1] ?? '';
  const current = parent[last];
  if (value === extra && isRecord(current))
    parent[last] = { ...current, extra: 1 };
  else parent[last] = value;
  return copy;
}

function expectSameCodec(candidate: unknown): void {
  const json = outcome(() => JSON.stringify(candidate));
  const decoded = codec.decode(json);
  expect(decoded).toEqual(reference.decode(json));
  if (decoded !== null)
    expect(codec.encode(decoded)).toBe(reference.encode(decoded));
}

function outcome(run: () => string): string {
  try {
    return run();
  } catch {
    return 'refused';
  }
}

const states = playedStates();

test('hand-written Pong state checks accept and encode exactly what the schema did', () => {
  expect(new Set(states.map((state) => state.phase)).size).toBe(3);
  assertProperty(
    'Pong codec matches its schema reference',
    fc.property(
      fc.constantFrom(...states),
      fc.constantFrom(...PATHS),
      odd,
      (state, path, value) => expectSameCodec(mutate(state, path, value))
    ),
    { numRuns: 4000 }
  );
});

for (const path of PATHS) {
  const field = path.join('.') || 'root';
  test(`every boundary edit of every played state matches the schema at ${field}`, () => {
    for (const state of states)
      for (const value of CONSTANTS)
        expectSameCodec(mutate(state, path, value));
  });
}

test('hand-written Pong input checks accept exactly what the schema did', () => {
  assertProperty(
    'Pong input matches its schema reference',
    fc.property(
      fc.record(
        { kind: fc.constantFrom<unknown>('direction', 'target', 'x', 1) },
        { requiredKeys: [] }
      ),
      odd,
      fc.constantFrom('direction', 'target', 'extra'),
      (base, value, key) => {
        const candidate = { ...base, [key]: value };
        expect<unknown>(parsePongInput(candidate)).toEqual(
          referencePongInput(candidate)
        );
      }
    ),
    { numRuns: 4000 }
  );
});
