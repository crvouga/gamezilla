import { expect, test } from 'bun:test';
import {
  type RollbackOptions,
  RollbackTimeline,
} from '@libs/game-simulation-shared-ts/rollback-timeline';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type {
  SimulationInput,
  SimulationStep,
} from '@pkgs/turn-game-shared-ts/simulation';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import fc from 'fast-check';

const OPTIONS: RollbackOptions = {
  tickRate: 60,
  seed: 'rollback',
  maxRollbackTicks: 12,
  maxPendingInputs: 64,
};

const step: SimulationStep<number, number> = (state, inputs, context) => {
  let next = (state * 31 + context.tick) % 2_147_483_647;
  for (const input of inputs)
    next =
      (next * 17 + input.value * 7 + input.sequence + input.playerId.length) %
      2_147_483_647;
  return (next + Math.floor(context.random() * 1000)) % 2_147_483_647;
};

function replay(
  inputs: ReadonlyMap<string, SimulationInput<number>>,
  through: number
): number[] {
  const rng = createSeededRng(OPTIONS.seed);
  const states = [0];
  for (let tick = 1; tick <= through; tick++) {
    const at = [...inputs.values()]
      .filter((input) => input.tick === tick)
      .sort((a, b) =>
        a.playerId !== b.playerId
          ? a.playerId < b.playerId
            ? -1
            : 1
          : a.sequence - b.sequence
      );
    states.push(
      step(states[tick - 1] ?? 0, at, {
        tick,
        deltaMs: 1000 / OPTIONS.tickRate,
        elapsedMs: (tick * 1000) / OPTIONS.tickRate,
        random: rng.fork(String(tick)).random,
      })
    );
  }
  return states;
}

const operation = fc.oneof(
  fc.record({
    kind: fc.constant('insert' as const),
    playerId: fc.constantFrom('left', 'right'),
    sequence: fc.integer({ min: 1, max: 12 }),
    offset: fc.integer({ min: -2, max: 15 }),
    value: fc.integer({ min: -3, max: 3 }),
  }),
  fc.record({
    kind: fc.constant('advance' as const),
    by: fc.integer({ min: 0, max: 6 }),
  }),
  fc.record({
    kind: fc.constant('confirm' as const),
    by: fc.integer({ min: 0, max: 8 }),
  }),
  fc.record({
    kind: fc.constant('rebase' as const),
    by: fc.integer({ min: 0, max: 14 }),
  })
);
type Operation = typeof operation extends fc.Arbitrary<infer T> ? T : never;

type Model = {
  readonly timeline: RollbackTimeline<number, number>;
  readonly accepted: Map<string, SimulationInput<number>>;
};

function rebase(model: Model, tick: number): void {
  const states = replay(model.accepted, tick);
  const acknowledged: Record<string, number> = {};
  for (const input of model.accepted.values())
    if (input.tick <= tick)
      acknowledged[input.playerId] = Math.max(
        acknowledged[input.playerId] ?? 0,
        input.sequence
      );
  model.timeline.rebase({ tick, state: states[tick] ?? 0, acknowledged });
  const kept = new Set(
    model.timeline
      .pending()
      .map((input) => `${input.playerId}:${input.sequence}`)
  );
  for (const [key, input] of model.accepted)
    if (input.tick > tick && !kept.has(key)) model.accepted.delete(key);
}

function apply(model: Model, op: Operation): void {
  const { timeline, accepted } = model;
  if (op.kind === 'advance') {
    timeline.advanceTo(timeline.presentTick() + op.by);
    return;
  }
  if (op.kind === 'confirm') {
    timeline.confirm(timeline.confirmedTick() + op.by);
    return;
  }
  if (op.kind === 'rebase') {
    rebase(model, timeline.confirmedTick() + op.by);
    return;
  }
  const input = {
    playerId: op.playerId,
    sequence: op.sequence,
    tick: timeline.confirmedTick() + op.offset,
    value: op.value,
  };
  const result = timeline.insert(input);
  if (result === 'inserted' || result === 'moved')
    accepted.set(`${op.playerId}:${op.sequence}`, input);
}

test('rolled-back present always equals replaying every accepted input from the start', () => {
  assertProperty(
    'rollback equals straight replay',
    fc.property(fc.array(operation, { maxLength: 80 }), (operations) => {
      const model: Model = {
        timeline: new RollbackTimeline({ tick: 0, state: 0 }, step, OPTIONS),
        accepted: new Map(),
      };
      for (const op of operations) {
        apply(model, op);
        const { timeline } = model;
        const states = replay(model.accepted, timeline.presentTick());
        expect(timeline.present()).toBe(states[timeline.presentTick()] ?? -1);
        expect(timeline.confirmed()).toBe(
          states[timeline.confirmedTick()] ?? -1
        );
        expect(
          timeline.presentTick() - timeline.confirmedTick()
        ).toBeLessThanOrEqual(OPTIONS.maxRollbackTicks);
      }
    }),
    { numRuns: 400 }
  );
});

test('confirmed inputs are final: a later copy or move of them is refused', () => {
  const timeline = new RollbackTimeline({ tick: 0, state: 0 }, step, OPTIONS);
  const input = { playerId: 'left', sequence: 1, tick: 3, value: 1 };
  expect(timeline.insert(input)).toBe('inserted');
  expect(timeline.confirm(5)).toBe(true);
  expect(timeline.insert({ ...input, tick: 7 })).toBe('confirmed');
  expect(timeline.insert({ ...input, sequence: 2, tick: 5 })).toBe('confirmed');
  expect(timeline.acknowledgments()).toEqual({ left: 1 });
});

test('prediction never runs further ahead of confirmation than the window', () => {
  const timeline = new RollbackTimeline({ tick: 10, state: 0 }, step, OPTIONS);
  expect(timeline.advanceTo(1000)).toBe(10 + OPTIONS.maxRollbackTicks);
  expect(
    timeline.insert({ playerId: 'left', sequence: 1, tick: 23, value: 1 })
  ).toBe('beyond-window');
  expect(timeline.confirm(14)).toBe(true);
  expect(timeline.advanceTo(1000)).toBe(14 + OPTIONS.maxRollbackTicks);
});
