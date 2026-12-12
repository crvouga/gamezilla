import { expect, test } from 'bun:test';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import {
  SimulationInputRelayed,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { SimulationReplica } from '@libs/game-simulation-shared-ts/simulation-replica';
import {
  pongGameShared,
  pongPositionCodec,
} from '@libs/pong-shared-ts/pong-game';
import type { PongState } from '@libs/pong-shared-ts/pong-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';

const SEED = 'pong-rollback';
const EPOCH = 'game:1:0';
const simulation = present(
  pongGameShared.registration.simulation,
  'pongGameShared.registration.simulation'
);
const TICK_MS = 1000 / simulation.timing.tickRate;

function isPong(value: unknown): value is PongState {
  return value !== null && typeof value === 'object' && 'paddles' in value;
}

function replicaFor(
  name: string,
  rig: {
    readonly time: ReturnType<typeof createHarnessClock>;
    readonly outbox: Map<string, Message[]>;
    readonly errors: number[];
  }
): SimulationReplica {
  const sent: Message[] = [];
  rig.outbox.set(name, sent);
  return new SimulationReplica({
    simulation,
    clock: rig.time.clock,
    send: (message) => {
      sent.push(message);
      return String(sent.length);
    },
    measure: (sample) => rig.errors.push(...sample.predictionErrors),
    origin: () => ({ seed: SEED, bots: [] }),
  });
}

function shown(replica: SimulationReplica): PongState {
  const state = replica.sample();
  if (!isPong(state)) throw new Error('no court presented');
  return state;
}

function court(initial: unknown = simulation.initialize(SEED)) {
  const time = createHarnessClock();
  const authority = new FixedStepSimulation(
    initial,
    (state, inputs, context) => simulation.step(state, inputs, context),
    { ...simulation.timing, seed: SEED }
  );
  const outbox = new Map<string, Message[]>();
  const errors: number[] = [];
  const device = (name: string) => replicaFor(name, { time, outbox, errors });
  const alice = device('alice');
  const bob = device('bob');
  let revision = 0;
  const publish = (state: unknown = authority.current()) => {
    revision += 1;
    const snapshot = authority.snapshot();
    const message = SimulationStateChanged({
      version: 1,
      epoch: EPOCH,
      revision,
      tick: snapshot.tick,
      paused: false,
      state: simulation.codec.encode(state),
      acknowledged: snapshot.acknowledged,
    });
    alice.receive(message, EPOCH);
    bob.receive(message, EPOCH);
  };
  const deliver = (from: string, relayTo: readonly SimulationReplica[]) => {
    for (const message of (outbox.get(from) ?? []).splice(0)) {
      if (!SubmitSimulationInput.is(message)) continue;
      const at = authority.committedTick();
      const input = message.payload;
      expect(authority.enqueue({ ...input }).accepted).toBe(true);
      for (const replica of relayTo)
        replica.receive(SimulationInputRelayed({ ...input, at }), EPOCH);
    }
  };
  const run = (ticks: number) => {
    for (let tick = 0; tick < ticks; tick++) {
      time.clock.advance(TICK_MS);
      authority.advanceTicks(1);
    }
  };
  return { alice, bob, authority, publish, deliver, run, shown, errors, time };
}

test('my paddle moves on the very next frame, and the authority later confirms exactly what I saw', () => {
  const c = court();
  c.publish();
  const before = c.shown(c.alice).paddles.left.y;
  c.alice.control('white', { kind: 'direction', direction: 1 });
  c.run(1);
  expect(c.shown(c.alice).paddles.left.y).toBeGreaterThan(before);
  c.deliver('alice', [c.alice, c.bob]);
  c.run(5);
  c.publish();
  expect(c.errors.every((error) => error === 0)).toBe(true);
  expect(c.errors.length).toBeGreaterThan(0);
});

test.each([0.001, 0.25, 0.75, 0.999])(
  'a press at fractional tick %f moves both paddles on the next refresh without jumping',
  (fraction) => {
    const c = court();
    c.publish();
    c.time.clock.advance(TICK_MS * fraction);
    const before = shown(c.alice);
    const tick = present(c.alice.sampledTick(), 'presented tick');
    expect(tick % 1).toBeCloseTo(fraction, 3);
    c.alice.control('white', { kind: 'direction', direction: 1 });
    c.alice.control('black', { kind: 'direction', direction: -1 });
    c.run(1);
    const after = shown(c.alice);
    for (const distance of [
      after.paddles.left.y - before.paddles.left.y,
      before.paddles.right.y - after.paddles.right.y,
    ]) {
      expect(distance).toBeGreaterThanOrEqual(5);
      expect(distance).toBeLessThanOrEqual(15);
    }
    c.deliver('alice', [c.alice, c.bob]);
    c.run(5);
    c.publish();
    expect(c.errors.length).toBeGreaterThan(0);
    expect(c.errors.every((error) => error === 0)).toBe(true);
  }
);

test("the other player's relayed control shows up before any snapshot confirms it", () => {
  const c = court();
  c.publish();
  c.run(1);
  const before = c.shown(c.alice).paddles.right.y;
  c.bob.control('black', { kind: 'direction', direction: -1 });
  c.deliver('bob', [c.alice, c.bob]);
  c.run(4);
  expect(c.shown(c.alice).paddles.right.y).toBeLessThan(before);
});

test('a lost relay is repaired by the next snapshot and both screens agree again', () => {
  const c = court();
  c.publish();
  c.run(1);
  c.bob.control('black', { kind: 'direction', direction: -1 });
  c.deliver('bob', [c.bob]);
  c.run(6);
  const stale = c.shown(c.alice).paddles.right.y;
  expect(stale).toBeGreaterThan(c.shown(c.bob).paddles.right.y);
  c.publish();
  const authority = simulation.codec.encode(c.authority.current());
  expect(c.alice.confirmedPosition()).toBe(authority);
  expect(c.bob.confirmedPosition()).toBe(authority);
  expect(c.shown(c.alice).paddles.right.y).toBeLessThan(stale);
});

test('a court that stopped hearing from the authority sends nothing more', () => {
  const c = court();
  c.publish();
  c.alice.control('white', { kind: 'direction', direction: 1 });
  c.deliver('alice', []);
  c.run(70);
  c.alice.pump();
  c.deliver('alice', []);
  expect(c.alice.isStale()).toBe(true);
  expect(c.authority.pendingFor('white')).toBe(0);
});

test('spin and the second-return bonus converge after a dropped input relay', () => {
  const rules = pongGameShared.registration.rules;
  const options = present(rules.configuration, 'options');
  const spin = present(options.apply(rules.initial(), 'returns=spin'), 'spin');
  const state = present(
    pongPositionCodec.decode(
      present(options.apply(spin, 'scoring=rally'), 'rally')
    ),
    'court'
  );
  const initial: PongState = {
    ...state,
    phase: 'playing',
    countdown: 0,
    ball: { x: 125, y: 400, vx: -480, vy: 0 },
    feedback: { ...state.feedback, paddles: 1, serves: 1 },
    variant: { ...present(state.variant, 'variant'), rally: 1, best: 1 },
  };
  const c = court(initial);
  c.publish();
  c.alice.control('white', { kind: 'direction', direction: 1 });
  c.deliver('alice', [c.alice]);
  c.run(6);
  expect(c.shown(c.alice).variant?.curve).toBe(1);
  expect(c.shown(c.bob).variant?.curve).toBe(0);
  c.publish();
  const encoded = simulation.codec.encode(c.authority.current());
  expect(c.bob.confirmedPosition()).toBe(encoded);
  expect(c.alice.confirmedPosition()).toBe(encoded);
  expect(c.shown(c.bob).variant).toMatchObject({ rally: 2, best: 2, curve: 1 });
});
