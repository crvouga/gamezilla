import { expect, test } from 'bun:test';
import { SimulationAuthority } from '@libs/game-session-shared-ts/simulation-authority';
import {
  SimulationInputRelayed,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import { raceSimulation } from './reference-simulation';

const EPOCH = 'race-round-1';

function relayRig() {
  const time = createHarnessClock();
  const simulation = raceSimulation();
  const relayed: Message[] = [];
  const published: Message[] = [];
  const authority = new SimulationAuthority(
    simulation,
    {
      epoch: EPOCH,
      controllers: new Map([['first', 'alice']]),
      codec: { encode: JSON.stringify, decode: () => null },
      parseInput: (value: unknown) =>
        typeof value === 'number' && Number.isSafeInteger(value) ? value : null,
    },
    {
      ...time,
      snapshotRate: 20,
      publish: (message) => published.push(message),
      relay: (message) => relayed.push(message),
      measure: () => {},
      inputProcessed: () => {},
      onError: (error) => {
        throw error;
      },
    }
  );
  const submit = (identity: string, tick: number, sequence = 1) =>
    authority.receive(
      {
        id: `input-${sequence}`,
        ts: 0,
        payload: SubmitSimulationInput({
          version: 1,
          epoch: EPOCH,
          playerId: 'first',
          sequence,
          tick,
          value: 4,
        }),
      },
      identity
    );
  return { authority, simulation, relayed, published, submit };
}

test('an accepted input is relayed at once with the tick it will apply on and the authority tick it arrived at', () => {
  const rig = relayRig();
  rig.simulation.advanceTicks(5);
  expect(rig.submit('alice', 8)).toBeNull();
  expect(rig.published).toEqual([]);
  const relay = rig.relayed[0];
  expect(relay !== undefined && SimulationInputRelayed.is(relay)).toBe(true);
  expect(relay?.payload).toEqual({
    version: 1,
    epoch: EPOCH,
    playerId: 'first',
    sequence: 1,
    tick: 8,
    value: 4,
    at: 5,
  });
  rig.authority.dispose();
});

test('a late input is relayed on the tick the authority moved it to', () => {
  const rig = relayRig();
  rig.simulation.advanceTicks(5);
  expect(rig.submit('alice', 4)).toBeNull();
  expect(rig.relayed[0]?.payload).toMatchObject({ tick: 6, at: 5 });
  rig.authority.dispose();
});

test('a refused or duplicate input is never relayed', () => {
  const rig = relayRig();
  expect(rig.submit('mallory', 3)).not.toBeNull();
  expect(rig.relayed).toEqual([]);
  expect(rig.submit('alice', 3)).toBeNull();
  expect(rig.submit('alice', 3)).toBeNull();
  expect(rig.relayed).toHaveLength(1);
  rig.authority.dispose();
});
