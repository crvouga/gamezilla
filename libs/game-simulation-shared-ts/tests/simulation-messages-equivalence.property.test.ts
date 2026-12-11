import { expect, test } from 'bun:test';
import {
  RequestSimulationSnapshot,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { z } from 'zod';

const integer = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const epoch = z.string().min(1).max(256);
const references = [
  {
    validate: SubmitSimulationInput.validatePayload,
    schema: z
      .object({
        version: z.literal(1),
        epoch,
        playerId: z.string().min(1).max(256),
        sequence: integer.min(1),
        tick: integer,
        value: z.unknown(),
      })
      .strict(),
    valid: {
      version: 1,
      epoch: 'e',
      playerId: 'left',
      sequence: 1,
      tick: 0,
      value: { kind: 'direction', direction: 1 },
    },
  },
  {
    validate: RequestSimulationSnapshot.validatePayload,
    schema: z.object({ version: z.literal(1) }).strict(),
    valid: { version: 1 },
  },
  {
    validate: SimulationStateChanged.validatePayload,
    schema: z
      .object({
        version: z.literal(1),
        epoch,
        revision: integer.min(1),
        tick: integer,
        paused: z.boolean(),
        state: z.string().max(65_536),
        acknowledged: z.record(z.string().min(1).max(256), integer),
      })
      .strict(),
    valid: {
      version: 1,
      epoch: 'e',
      revision: 1,
      tick: 0,
      paused: false,
      state: '{}',
      acknowledged: { left: 3 },
    },
  },
] as const;

const KEYS = [
  'version',
  'epoch',
  'playerId',
  'sequence',
  'tick',
  'value',
  'revision',
  'paused',
  'state',
  'acknowledged',
  'extra',
];
const ABSENT = Symbol('absent');
const VALUES: readonly unknown[] = [
  ABSENT,
  undefined,
  null,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  -1,
  0,
  1,
  2,
  1.5,
  2 ** 53,
  Number.MAX_SAFE_INTEGER,
  '',
  'x',
  'x'.repeat(256),
  'x'.repeat(257),
  'x'.repeat(65_536),
  'x'.repeat(65_537),
  true,
  false,
  [],
  {},
  { left: 1 },
  { '': 1 },
  { left: -1 },
  { left: 1.5 },
  { left: 'x' },
  { ['x'.repeat(257)]: 1 },
];

function edited(base: object, key: string, value: unknown): unknown {
  const copy: Record<string, unknown> = { ...base };
  if (value === ABSENT) delete copy[key];
  else copy[key] = value;
  return copy;
}

test('every single-field edit of each simulation message is judged as its schema judged it', () => {
  for (const { validate, schema, valid } of references)
    for (const key of KEYS)
      for (const value of VALUES) {
        const candidate = edited(valid, key, value);
        expect(validate(candidate)).toBe(schema.safeParse(candidate).success);
      }
});

test('arbitrary values are judged as the schemas judged them', () => {
  assertProperty(
    'simulation messages match their schema references',
    fc.property(fc.constantFrom(...references), fc.anything(), (ref, value) => {
      expect(ref.validate(value)).toBe(ref.schema.safeParse(value).success);
    }),
    { numRuns: 2000 }
  );
});
