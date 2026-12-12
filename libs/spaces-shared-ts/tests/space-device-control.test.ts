import { expect, test } from 'bun:test';
import {
  RequestSimulationSnapshot,
  SubmitSimulationInput,
} from '@libs/game-simulation-shared-ts/simulation-messages';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { Message } from '@pkgs/message-shared-ts/message';
import {
  ROOM_PRESENCE_IDENTITY,
  ROOM_SCHEDULER_IDENTITY,
} from '@pkgs/room-root-shared-ts/builtin';
import type { LiveRoomPorts } from '@pkgs/room-root-shared-ts/runtime';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import {
  assertRoomModuleName,
  type RoomActor,
  type RoomCommand,
} from '@pkgs/room-root-shared-ts/types';
import { Increment } from '../src/counter';
import { SelectGame } from '../src/games';
import { NoteActivity } from '../src/space-activity';
import {
  PreviewPuzzlePath,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '../src/space-device-control';
import { deviceControlledRuntime } from '../src/space-device-runtime';
import { SpaceMembersRoomAttr } from '../src/space-members-messages';
import { createSpaceModule } from '../src/space-module';
import { createSpaceRoomAuthorizer } from '../src/space-room-authorize';
import {
  ApplySpaceMembership,
  ObserveSpacePresence,
} from '../src/space-service-command';

const a = { id: 'alice', clientId: 'first' };
const b = { id: 'alice', clientId: 'second' };
const c = { id: 'bob', clientId: 'third' };
function room() {
  const module = createSpaceModule(assertRoomModuleName('space'), [], {
    now: () => 100,
    random: () => 0.5,
    authority: true,
  });
  let state = module.commands.initialState();
  let seq = 0;
  function post(payload: Message, identity = 'alice', clientId?: string) {
    const command: RoomCommand = {
      id: `cmd-${++seq}`,
      ts: 100,
      payload,
      ...(clientId === undefined ? {} : { clientId }),
    };
    const result = module.commands.handleCommand(state, command, identity);
    if (result.ok)
      for (const event of result.events)
        state = module.commands.applyEvent(state, event);
    return result;
  }
  function presence(roster: readonly RoomActor[]) {
    const payload = module.connections.presenceCommand?.(
      state,
      [...new Set(roster.map((x) => x.id))],
      roster
    );
    if (payload) expect(post(payload, ROOM_PRESENCE_IDENTITY).ok).toBe(true);
  }
  return {
    post,
    presence,
    module,
    get state() {
      return state;
    },
    control: (id = 'alice') => SpaceDeviceControlAttr.controls.from(state)[id],
  };
}
function wrapped(
  clientId: string,
  token: string,
  command: Message = Increment({})
) {
  return SpaceDeviceCommand({ clientId, token, command });
}

test('first viewing device controls, away connections do not; different accounts control independently', () => {
  const r = room();
  r.presence([{ id: 'alice', clientId: 'away:hidden' }, a, b, c]);
  expect(r.control()?.clientId).toBe('first');
  expect(r.control('bob')?.clientId).toBe('third');
  expect(
    r.post(wrapped('first', r.control()?.token ?? ''), 'alice', 'first').ok
  ).toBe(true);
  expect(
    r.post(wrapped('second', r.control()?.token ?? ''), 'alice', 'second').ok
  ).toBe(false);
  expect(
    r.post(wrapped('third', r.control('bob')?.token ?? ''), 'bob', 'third').ok
  ).toBe(true);
});

test('CAS transfers fence simultaneous claims and delayed commands, including ABA transfers', () => {
  const r = room();
  r.presence([a, b]);
  const original = r.control()?.token ?? '';
  expect(
    r.post(
      UseSpaceDevice({ clientId: 'second', expectedToken: original }),
      'alice',
      'second'
    ).ok
  ).toBe(true);
  const transferred = r.control()?.token ?? '';
  expect(transferred).not.toBe(original);
  expect(
    r.post(
      UseSpaceDevice({ clientId: 'first', expectedToken: original }),
      'alice',
      'first'
    ).ok
  ).toBe(false);
  expect(r.post(wrapped('first', original), 'alice', 'first').ok).toBe(false);
  expect(
    r.post(
      UseSpaceDevice({ clientId: 'first', expectedToken: transferred }),
      'alice',
      'first'
    ).ok
  ).toBe(true);
  expect(r.control()?.token).not.toBe(original);
  expect(r.post(wrapped('first', original), 'alice', 'first').ok).toBe(false);
});

test('disconnect and reconnect preserve owner; remaining device explicitly reclaims', () => {
  const r = room();
  r.presence([a, b]);
  const owner = r.control();
  r.presence([b]);
  expect(r.control()).toEqual(owner);
  expect(
    r.post(wrapped('first', owner?.token ?? ''), 'alice', 'first').ok
  ).toBe(false);
  r.presence([b, a]);
  expect(r.control()).toEqual(owner);
  r.presence([b]);
  expect(
    r.post(
      UseSpaceDevice({
        clientId: 'second',
        expectedToken: owner?.token ?? null,
      }),
      'alice',
      'second'
    ).ok
  ).toBe(true);
  r.presence([b, a]);
  expect(r.control()?.clientId).toBe('second');
});

test('claims and commands bind client and member to authenticated metadata', () => {
  const r = room();
  r.presence([a, b, c]);
  const token = r.control()?.token ?? '';
  for (const [identity, clientId] of [
    ['alice', 'second'],
    ['bob', 'third'],
    ['alice', undefined],
  ]) {
    expect(
      r.post(
        UseSpaceDevice({ clientId: 'first', expectedToken: token }),
        identity,
        clientId
      ).ok
    ).toBe(false);
    expect(r.post(wrapped('first', token), identity, clientId).ok).toBe(false);
  }
  expect(
    r.post(
      UseSpaceDevice({ clientId: 'absent', expectedToken: token }),
      'alice',
      'absent'
    ).ok
  ).toBe(false);
  expect(
    r.post(
      UseSpaceDevice({ clientId: 'second', expectedToken: null }),
      'alice',
      'second'
    ).ok
  ).toBe(false);
});

test('unwrapped authenticated commands fail closed; local fixtures and system commands remain supported', () => {
  const r = room();
  expect(r.post(Increment({})).ok).toBe(true);
  expect(r.post(Increment({}), 'alice', 'first').ok).toBe(false);
  r.presence([a, b]);
  expect(r.post(Increment({})).ok).toBe(false);
  expect(r.post(Increment({}), 'alice', 'first').ok).toBe(false);
  expect(r.post(Increment({}), ROOM_SCHEDULER_IDENTITY).ok).toBe(true);
  expect(
    r.post(NoteActivity({ clientId: 'second', at: 100 }), 'alice', 'second').ok
  ).toBe(true);
  expect(
    r.post(NoteActivity({ clientId: 'first', at: 100 }), 'alice', 'second').ok
  ).toBe(false);
});

test('device-only presence updates do not mark membership away', () => {
  const r = room();
  r.post(
    ApplySpaceMembership({ memberId: 'alice', change: 'joined' }),
    ROOM_SERVICE_IDENTITY
  );
  r.presence([a]);
  r.presence([a, b]);
  r.presence([b]);
  expect(SpaceMembersRoomAttr.away.from(r.state)).toEqual({});
  r.presence([]);
  expect(SpaceMembersRoomAttr.away.from(r.state)).toEqual({ alice: 100 });
  expect(r.control()?.clientId).toBe('first');
  expect(
    r.post(
      ObserveSpacePresence({ present: [], roster: [c] }),
      'alice',
      'second'
    ).ok
  ).toBe(false);
});

test('device envelope cannot bypass host, membership, game, or service permission checks', async () => {
  const authorize = createSpaceRoomAuthorizer([
    {
      id: 'test',
      commandRouters: [],
      eventRouters: [],
      recoverEffects: () => [],
      permissionForCommand: (msg) =>
        msg.type === Increment.type
          ? { key: PERMISSION.spacesStop, reason: 'host only' }
          : null,
    },
  ]);
  const check = (command: Message, grants: string[]) =>
    authorize(
      'alice',
      'space:one',
      {
        id: 'id',
        ts: 1,
        payload: SpaceDeviceCommand({ clientId: 'first', token: 't', command }),
      },
      grants
    );
  expect(
    (await check(SelectGame({ game: 'test' }), [PERMISSION.spacesParticipate]))
      .ok
  ).toBe(false);
  expect((await check(Increment({}), [PERMISSION.spacesParticipate])).ok).toBe(
    false
  );
  expect(
    (
      await check(
        ApplySpaceMembership({ memberId: 'alice', change: 'joined' }),
        [PERMISSION.spacesParticipate]
      )
    ).ok
  ).toBe(false);
  expect(
    (
      await check(SelectGame({ game: 'test' }), [
        PERMISSION.spacesParticipate,
        PERMISSION.spacesSelectGame,
      ])
    ).ok
  ).toBe(true);
  expect((await check(SelectGame({ game: 'test' }), [])).ok).toBe(false);
  expect(
    (await check(wrapped('first', 't'), [PERMISSION.spacesParticipate])).ok
  ).toBe(false);
});

test('real-time runtime input is fenced while follower snapshot requests still work', () => {
  const r = room();
  r.presence([a, b]);
  const received: RoomCommand[] = [];
  const runtime = deviceControlledRuntime(() => ({
    dispose() {},
    stateChanged() {},
    receiveSignal: (command) => {
      received.push(command);
      return null;
    },
  }))(runtimePorts());
  runtime.stateChanged(r.state);
  const input = SubmitSimulationInput({
    version: 1,
    epoch: 'epoch',
    playerId: 'alice',
    sequence: 1,
    tick: 1,
    value: 'up',
  });
  const command = {
    id: 'input',
    ts: 100,
    clientId: 'first',
    payload: SpaceDeviceCommand({
      clientId: 'first',
      token: r.control()?.token ?? '',
      command: input,
    }),
  };
  expect(runtime.receiveSignal(command, 'alice', a)).toBeNull();
  expect(received[0]?.payload).toEqual(input);
  r.presence([]);
  runtime.stateChanged(r.state);
  expect(runtime.receiveSignal(command, 'alice', b)).not.toBeNull();
  expect(runtime.receiveSignal(command, 'alice', a)).toBeNull();
  r.presence([a, b]);
  r.post(
    UseSpaceDevice({
      clientId: 'second',
      expectedToken: r.control()?.token ?? null,
    }),
    'alice',
    'second'
  );
  runtime.stateChanged(r.state);
  expect(runtime.receiveSignal(command, 'alice', a)).not.toBeNull();
  expect(
    runtime.receiveSignal({ ...command, payload: input }, 'alice', a)
  ).not.toBeNull();
  expect(
    runtime.receiveSignal(
      { ...command, payload: RequestSimulationSnapshot({ version: 1 }) },
      'alice',
      a
    )
  ).toBeNull();
  expect(received).toHaveLength(3);
});

test('puzzle path previews are sent only by the controlling device and only to its account', () => {
  const r = room();
  r.presence([a, b, c]);
  const published: unknown[] = [];
  const runtime = deviceControlledRuntime()({
    ...runtimePorts(),
    broadcast: (payload, audience) => published.push({ payload, audience }),
    commitCommand: async () => {
      throw new Error('A preview must never be committed');
    },
  });
  runtime.stateChanged(r.state);
  const preview = PreviewPuzzlePath({
    attemptId: 'attempt',
    positionId: 'position',
    action: '{"pairId":"pair-1","cells":[{"x":0,"y":0}]}',
  });
  const send = (actor: RoomActor) =>
    runtime.receiveSignal(
      {
        id: 'signal:preview',
        ts: 100,
        clientId: actor.clientId,
        payload: wrapped(actor.clientId, r.control()?.token ?? '', preview),
      },
      actor.id,
      actor
    );
  expect(send(b)).not.toBeNull();
  expect(send(c)).not.toBeNull();
  expect(published).toEqual([]);
  expect(send(a)).toBeNull();
  expect(published).toEqual([{ payload: preview, audience: ['alice'] }]);
});

function runtimePorts(): LiveRoomPorts {
  return {
    clock: { now: () => 0 },
    timers: {
      setTimeout: () => 0,
      clearTimeout: () => {},
      setInterval: () => 0,
      clearInterval: () => {},
    },
    saveLiveState: async () => false,
    broadcast: () => {},
    commitCommand: async () => {},
    enqueue: (work) => work(),
    onError: (error) => {
      throw error;
    },
  };
}

test('uninitialized offline local rooms accept stamped commands without weakening the server', () => {
  const module = createSpaceModule(assertRoomModuleName('space'), [], {
    now: () => 0,
    random: () => 0,
    authority: false,
  });
  expect(
    module.commands.handleCommand(
      module.commands.initialState(),
      { id: 'local', ts: 0, clientId: 'first', payload: Increment({}) },
      'alice'
    ).ok
  ).toBe(true);
});

test('leaving and rejoining revokes the old control token while a disconnect retains it', () => {
  const r = room();
  r.presence([a, c]);
  const token = r.control()?.token ?? '';
  r.presence([c]);
  expect(r.control()?.token).toBe(token);
  expect(
    r.post(
      ApplySpaceMembership({ memberId: 'alice', change: 'left' }),
      ROOM_SERVICE_IDENTITY
    ).ok
  ).toBe(true);
  expect(r.control()).toBeUndefined();
  expect(r.control('bob')).toBeDefined();
  r.post(
    ApplySpaceMembership({ memberId: 'alice', change: 'joined' }),
    ROOM_SERVICE_IDENTITY
  );
  r.presence([a, c]);
  expect(r.control()?.token).not.toBe(token);
  expect(r.post(wrapped('first', token), 'alice', 'first').ok).toBe(false);
  r.post(
    ApplySpaceMembership({ memberId: 'alice', change: 'ended' }),
    ROOM_SERVICE_IDENTITY
  );
  expect(SpaceDeviceControlAttr.controls.from(r.state)).toEqual({});
  expect(SpaceDeviceControlAttr.roster.from(r.state)).toEqual([]);
});
