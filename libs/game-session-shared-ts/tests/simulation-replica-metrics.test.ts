import { expect, test } from 'bun:test';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import {
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { SimulationReplica } from '@libs/game-simulation-shared-ts/simulation-replica';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import { continuousRaceGame } from './reference-continuous-game';

const SEED = 'race-seed';
const EPOCH = 'race:1';

function rig(presentation: RegisteredSimulation['presentation']) {
  const base = present(
    continuousRaceGame.registration.simulation,
    'continuousRaceGame.registration.simulation'
  );
  const simulation = {
    ...base,
    ...(presentation === undefined ? {} : { presentation }),
  };
  const errors: number[] = [];
  const sent: Message[] = [];
  const { clock } = createHarnessClock();
  const replica = new SimulationReplica({
    simulation,
    clock,
    send: (message) => {
      sent.push(message);
      return `input-${sent.length}`;
    },
    measure: (sample) => errors.push(...sample.predictionErrors),
    origin: () => ({ seed: SEED, bots: [] }),
  });
  const authority = new FixedStepSimulation(
    simulation.initialize(SEED),
    (state, inputs, context) => simulation.step(state, inputs, context),
    { ...simulation.timing, seed: SEED }
  );
  let revision = 0;
  const publish = (state: unknown = authority.current()) => {
    const snapshot = authority.snapshot();
    revision += 1;
    replica.receive(
      SimulationStateChanged({
        version: 1,
        epoch: EPOCH,
        revision,
        tick: snapshot.tick,
        paused: false,
        state: simulation.codec.encode(state),
        acknowledged: snapshot.acknowledged,
      }),
      EPOCH
    );
  };
  const deliver = () => {
    for (const message of sent.splice(0))
      if (SubmitSimulationInput.is(message))
        authority.enqueue({ ...message.payload });
  };
  return { replica, authority, errors, publish, deliver };
}

function playOneInput(presentation: RegisteredSimulation['presentation']) {
  const run = rig(presentation);
  run.publish();
  expect(run.replica.control('white', 4)).toBe(true);
  run.deliver();
  run.authority.advanceTicks(8);
  return run;
}

test('a confirmed prediction is reported as no error', () => {
  const run = playOneInput({ predictionError: () => 0.5 });
  run.publish();
  expect(run.errors).toEqual([0]);
});

test.each([0, 0.25, 1, null, Number.NaN, Number.POSITIVE_INFINITY, -0.1, 1.1])(
  'a corrected prediction reports only a normalized finite distance: %s',
  (error) => {
    const run = playOneInput({ predictionError: () => error });
    run.publish({ distance: -1, luck: 0, inputs: [] });
    const valid =
      error !== null && Number.isFinite(error) && error >= 0 && error <= 1;
    expect(run.errors).toEqual(valid ? [error] : []);
  }
);

test('a game without a distance comparator emits no fabricated error', () => {
  const run = playOneInput(undefined);
  run.publish({ distance: -1, luck: 0, inputs: [] });
  run.publish();
  expect(run.errors).toEqual([]);
});
