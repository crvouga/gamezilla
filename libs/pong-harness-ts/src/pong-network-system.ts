import { simulationDeviceRoom } from '@libs/game-session-harness-ts/simulation-device-room';
import {
  simulationRoomCourt,
  simulationRoomFixture,
} from '@libs/game-session-harness-ts/simulation-room-fixture';
import { connectSimulationRoomFixture } from '@libs/game-session-harness-ts/simulation-room-presentation';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import {
  type SimulationSnapshotPayload,
  SimulationStateChanged,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  pongGameShared,
  pongPositionCodec,
} from '@libs/pong-shared-ts/pong-game';
import type { PongState } from '@libs/pong-shared-ts/pong-state';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { ROOM_VIRTUAL_RUNTIME } from '@pkgs/room-root-harness-ts/boot';
import { createRoomHarnessRuntime } from '@pkgs/room-root-harness-ts/create-room-harness';
import type { RoomFaultProfile } from '@pkgs/room-root-harness-ts/network';

function rallyPosition(seed: string): string {
  const game = present(
    pongGameShared.registration.simulation,
    'pongGameShared.registration.simulation'
  );
  const engine = new FixedStepSimulation(game.initialize(seed), game.step, {
    ...game.timing,
    seed,
  });
  for (let tick = 0; tick < game.timing.tickRate * 3.75; tick++)
    engine.advanceTicks(1);
  return game.codec.encode(engine.snapshot().state);
}

type PongView = {
  readonly position: string | null;
  readonly paused: boolean;
  readonly stale: boolean;
};

type PongInterruption = {
  readonly id: string;
  readonly before: string | null;
  readonly offline: string | null;
  readonly paused: boolean[];
};

type NetworkRoom = Parameters<typeof connectSimulationRoomFixture>[1]['room'];

type NetworkRecord = {
  readonly views: Map<string, PongView>;
  readonly history: Map<string, PongState[]>;
  readonly errors: unknown[];
  readonly signals: Map<string, SimulationSnapshotPayload>;
  readonly connections: Map<
    string,
    ReturnType<typeof connectSimulationRoomFixture>
  >;
};

function noInterruption(): PongInterruption | null {
  return null;
}

function appendHistory(
  history: Map<string, PongState[]>,
  owner: string,
  state: PongState
): void {
  const states = history.get(owner) ?? [];
  states.push(state);
  history.set(owner, states);
}

function recordView(record: NetworkRecord, owner: string, view: PongView) {
  const previous = record.views.get(owner);
  record.views.set(owner, view);
  if (previous?.position === view.position) return;
  const state =
    view.position === null ? null : pongPositionCodec.decode(view.position);
  if (view.position !== null && state === null)
    record.errors.push(
      new Error('The Pong presentation produced an invalid court')
    );
  if (state !== null) appendHistory(record.history, owner, state);
}

function connectNetworkOwner(
  session: Session,
  record: NetworkRecord,
  owner: string,
  room: NetworkRoom
) {
  const connection = connectSimulationRoomFixture(pongGameShared, {
    owner,
    room,
    clock: session.ports.clock,
    timers: session.ports.timers,
    createId: session.ports.createId,
    changed: (view) => recordView(record, owner, view),
    failed: (error) => record.errors.push(error),
  });
  session.onDispose(connection.dispose);
  return connection;
}

async function createNetworkPong(session: Session) {
  const id = session.ports.createId();
  const kit = await createRoomHarnessRuntime({
    session,
    module: simulationRoomFixture(
      {
        game: pongGameShared,
        id,
        viewers: ['carol'],
        position: rallyPosition(id),
      },
      session.ports.clock,
      session.ports.random
    ),
    topic: 'space:pong-network',
  });
  Object.assign(session, { waitForIdle: kit.drain });
  const record: NetworkRecord = {
    views: new Map(),
    history: new Map(),
    errors: [],
    signals: new Map(),
    connections: new Map(),
  };
  for (const owner of ['alice', 'bob', 'carol']) {
    const client = await kit.addClient({ id: owner });
    await kit.drain();
    const room = present(client.room(), 'client.room()');
    session.onDispose(
      room.subscribeSignal((message) => {
        if (SimulationStateChanged.is(message))
          record.signals.set(owner, message.payload);
      })
    );
    record.connections.set(
      owner,
      connectNetworkOwner(session, record, owner, room)
    );
  }
  await kit.runFor(20);
  return {
    session,
    kit,
    views: record.views,
    history: record.history,
    errors: record.errors,
    signals: record.signals,
    connections: record.connections,
    interruption: noInterruption(),
  };
}
export type PongNetwork = Awaited<ReturnType<typeof createNetworkPong>>;

function guidePlayers(s: PongNetwork): void {
  present(
    s.connections.get('alice'),
    "s.connections .get('alice')"
  ).replica.control('white', { kind: 'target', target: 0.3 });
  present(
    s.connections.get('bob'),
    "s.connections .get('bob')"
  ).replica.control('black', { kind: 'target', target: 0.7 });
}

export const impairPongDelivery = defineAction({
  name: 'impairPongDelivery',
  act: async (
    s: PongNetwork,
    faults: RoomFaultProfile,
    holdViewer: boolean
  ) => {
    const effects = ['alice', 'bob', 'carol'].map((id) =>
      s.kit.net(id).set(faults)
    );
    const held = holdViewer
      ? s.kit.net('carol').set({ toClient: 'hold' })
      : null;
    try {
      guidePlayers(s);
      for (let frame = 0; frame < 12; frame++) await s.kit.scheduler.runFor(25);
    } finally {
      held?.restore();
      for (const effect of effects) effect.restore();
    }
    await s.kit.recoverAll();
  },
});

export const interruptPongConnection = defineAction({
  name: 'interruptPongConnection',
  act: async (s: PongNetwork, id: 'alice' | 'bob' | 'carol') => {
    const before = present(s.views.get(id), 's.views.get(id)').position;
    await s.kit.node(id).disconnect();
    await s.kit.runFor(80);
    s.interruption = {
      id,
      before,
      offline: present(s.views.get(id), 's.views.get(id)').position,
      paused: ['alice', 'bob'].map(
        (who) => present(s.views.get(who), 's.views.get(who)').paused
      ),
    };
    await s.kit.node(id).reconnect();
    await s.kit.runFor(20);
  },
});

function pongDeviceRoom(s: PongNetwork, id: string) {
  const client = present(s.kit.clients.get(id), 'Pong client');
  return simulationDeviceRoom(present(client.room(), 'Pong room'), id);
}

export const challengePongInput = defineAction({
  name: 'challengePongInput',
  act: async (s: PongNetwork) => {
    const court = simulationRoomCourt(await s.kit.server.readCommittedState());
    if (court === null) throw new Error('No live Pong authority');
    const epoch = `${court.execution.epoch}:${court.execution.inputGeneration}`;
    pongDeviceRoom(s, 'carol').sendSignal(
      SubmitSimulationInput({
        version: 1,
        epoch,
        playerId: 'white',
        sequence: 9000,
        tick: court.execution.tick + 3,
        value: { kind: 'target', target: 1 },
      })
    );
    pongDeviceRoom(s, 'alice').sendSignal(
      SubmitSimulationInput({
        version: 1,
        epoch,
        playerId: 'white',
        sequence: 9000,
        tick: 1,
        value: { kind: 'target', target: 1 },
      })
    );
    await s.kit.drain();
  },
});

export const settlePongDelivery = defineAction({
  name: 'settlePongDelivery',
  act: async (s: PongNetwork) => {
    for (let frame = 0; frame < 20; frame++) {
      guidePlayers(s);
      await s.kit.runFor(20);
    }
    for (const connection of s.connections.values())
      connection.replica.release();
    await s.kit.drain();
    await s.kit.server.setAvailability(false);
    await s.kit.runFor(20);
  },
});

export const pongNetworkSystem = defineSystem({
  name: 'pong-adverse-delivery',
  runtimes: [ROOM_VIRTUAL_RUNTIME],
  create: createNetworkPong,
  actions: [
    impairPongDelivery,
    interruptPongConnection,
    challengePongInput,
    settlePongDelivery,
  ],
});

export async function readPongNetwork(s: PongNetwork) {
  const authority = simulationRoomCourt(
    await s.kit.server.readCommittedState()
  );
  return {
    progress:
      authority === null
        ? null
        : { phase: authority.execution.phase, tick: authority.execution.tick },
    peers: [...s.views].map(([id, view]) => {
      const execution = simulationRoomCourt(
        present(s.kit.clients.get(id), 's.kit.clients.get(id)').snapshot()
      )?.execution;
      const signal = s.signals.get(id);
      return {
        id,
        paused: view.paused,
        stale: view.stale,
        generation: execution?.inputGeneration,
        signal:
          signal === undefined
            ? null
            : {
                paused: signal.paused,
                tick: signal.tick,
                revision: signal.revision,
                matches:
                  execution !== undefined &&
                  signal.epoch ===
                    `${execution.epoch}:${execution.inputGeneration}`,
              },
      };
    }),
    authority,
    views: [...s.views.values()],
    history: [...s.history.values()],
    errors: s.errors,
    interruption: s.interruption,
    spectatorRejection: present(
      s.kit.clients.get('carol'),
      "s.kit.clients.get('carol')"
    ).lastRejection(),
  };
}
