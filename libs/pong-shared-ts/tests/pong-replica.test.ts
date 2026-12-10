import { expect, test } from 'bun:test';
import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import { SimulationReplica } from '@libs/game-simulation-shared-ts/simulation-replica';
import {
  pongGameShared,
  pongPositionCodec,
} from '@libs/pong-shared-ts/pong-game';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';

function replica() {
  const time = createHarnessClock();
  const sent: Message[] = [];
  const measures: Parameters<
    ConstructorParameters<typeof SimulationReplica>[0]['measure']
  >[0][] = [];
  const simulation = present(
    pongGameShared.registration.simulation,
    'pongGameShared.registration.simulation'
  );
  const encodePosition = (value: unknown) => simulation.codec.encode(value);
  const decodePosition = (value: unknown) =>
    present(
      pongPositionCodec.decode(encodePosition(value)),
      'decoded Pong position'
    );
  const initial = SimulationStateChanged({
    version: 1,
    epoch: 'game:1:0',
    revision: 1,
    tick: 10,
    paused: false,
    state: encodePosition(simulation.initialize('replica')),
    acknowledged: {},
  });
  const client = new SimulationReplica({
    simulation,
    clock: time.clock,
    send: (message) => {
      sent.push(message);
      return String(sent.length);
    },
    measure: (sample) => measures.push(sample),
  });
  const sample = () =>
    decodePosition(present(client.sample(), 'replica sample'));
  return { ...time, client, sent, initial, sample, measures };
}

test('input acknowledgment timing uses the client clock and counts each input once', () => {
  // regression: simulation-input-ack-timing-unreported
  const rig = replica();
  rig.client.receive(rig.initial, 'game:1:0');
  rig.clock.advance(37);
  rig.client.control('white', { kind: 'direction', direction: 1 });
  rig.client.pump();
  rig.clock.advance(63);
  const acknowledged = SimulationStateChanged({
    ...rig.initial.payload,
    revision: 2,
    tick: 13,
    acknowledged: { white: 1 },
  });
  expect(rig.client.receive(acknowledged, 'game:1:0')).toBe(true);
  expect(rig.measures.at(-1)).toMatchObject({ acknowledgmentMs: [63] });
  rig.clock.advance(10);
  rig.client.receive(
    SimulationStateChanged({ ...acknowledged.payload, revision: 3 }),
    'game:1:0'
  );
  expect(rig.measures.at(-1)).toMatchObject({ acknowledgmentMs: [] });
});

test.each(['reset', 'epoch', 'pause'] as const)(
  '%s discards old input acknowledgment timing',
  (change) => {
    const rig = replica();
    rig.client.receive(rig.initial, 'game:1:0');
    rig.client.control('white', { kind: 'direction', direction: 1 });
    rig.client.pump();
    rig.clock.advance(63);
    if (change === 'reset') rig.client.reset();
    const epoch = change === 'epoch' ? 'game:1:2' : 'game:1:0';
    rig.client.receive(
      SimulationStateChanged({
        ...rig.initial.payload,
        epoch,
        revision: 2,
        tick: 13,
        paused: change === 'pause',
        acknowledged: { white: 1 },
      }),
      epoch
    );
    expect(rig.measures.at(-1)).toMatchObject({ acknowledgmentMs: [] });
    expect(rig.measures.at(-1)).toMatchObject({ predictionErrors: [] });
  }
);

test.each(['phase', 'point'] as const)(
  '%s boundaries are not comparable prediction samples',
  (boundary) => {
    const rig = replica();
    rig.client.receive(rig.initial, 'game:1:0');
    rig.client.control('white', { kind: 'direction', direction: 1 });
    rig.client.pump();
    const before = present(
      pongPositionCodec.decode(rig.initial.payload.state),
      'pongPositionCodec.decode(rig.initial.payload.state)'
    );
    const state =
      boundary === 'phase'
        ? {
            ...before,
            phase: 'playing' as const,
            countdown: 0,
            ball: { ...before.ball, vx: 480 },
          }
        : {
            ...before,
            score: { ...before.score, left: 1 },
            feedback: { ...before.feedback, points: 1 },
          };
    expect(
      rig.client.receive(
        SimulationStateChanged({
          ...rig.initial.payload,
          revision: 2,
          tick: 13,
          state: pongPositionCodec.encode(state),
          acknowledged: { white: 1 },
        }),
        'game:1:0'
      )
    ).toBe(true);
    expect(rig.measures.at(-1)).toMatchObject({ predictionErrors: [] });
  }
);
