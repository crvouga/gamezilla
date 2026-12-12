import {
  MATCH_GAME_KEY,
  matchRoomGame,
  matchRoomTopic,
} from '@libs/game-matchmaking-shared-ts/match-room';
import type { GameRegistration } from '@libs/game-session-shared-ts/game-definition';
import { GAME_SESSION_GRANT_KEYS } from '@libs/game-session-shared-ts/game-session-permissions';
import {
  GameSessionsAttr,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { SubmitMatchSimulationInput } from '@libs/game-session-shared-ts/simulation-match-input';
import { SubmitSimulationInput } from '@libs/game-simulation-shared-ts/simulation-messages';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { gameModules } from '@libs/spaces-shared-ts/game-modules';
import { GamesRoomAttr } from '@libs/spaces-shared-ts/games';
import {
  isSpaceDevicePassiveCommand,
  SpaceDeviceCommand,
  SpaceDeviceControlAttr,
  UseSpaceDevice,
} from '@libs/spaces-shared-ts/space-device-control';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import { createSpaceModule } from '@libs/spaces-shared-ts/space-module';
import { createSpaceRoomAuthorizer } from '@libs/spaces-shared-ts/space-room-authorize';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Message } from '@pkgs/message-shared-ts/message';
import { InMemoryClientStorage } from '@pkgs/room-adapter-memory-shared-ts/client-storage';
import { LoopbackRoomTransport } from '@pkgs/room-adapter-memory-shared-ts/loopback-transport';
import { InMemoryRoomStorage } from '@pkgs/room-adapter-memory-shared-ts/room-storage';
import { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { RoomServer } from '@pkgs/room-root-server-ts/room-server';
import type { ClientRoomStorage } from '@pkgs/room-root-shared-ts/core-storage';
import { createTimerScheduleStack } from '@pkgs/room-root-shared-ts/timer-schedule-stack';
import {
  assertRoomModuleName,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { gameSides } from '@pkgs/turn-game-shared-ts/game-rules';
import { continuousRaceGame } from './reference-continuous-game';

type HarnessTime = ReturnType<typeof createHarnessClock>;
type LiveSides = ReturnType<typeof gameSides>;

function counter(): () => number {
  let issued = 0;
  return () => {
    issued += 1;
    return issued;
  };
}

function liveBaseModule(
  definition: GameRegistration,
  matched: boolean,
  time: HarnessTime
) {
  const custom = createSpaceModule(
    assertRoomModuleName('race-live'),
    [definition],
    { now: time.clock.now, random: () => 0, authority: true }
  );
  if (!matched) return custom;
  return present(
    gameModules([definition]).flatMap((game) => game.matchRooms ?? [])[0],
    'gameModules([definition]).flatMap((game) => game.matchRooms ?? [])[0]'
  );
}

function liveGame(
  definition: GameRegistration,
  sides: LiveSides,
  local: boolean | 'players'
) {
  const extra = (side: 'red' | 'blue', person: string) =>
    sides.includes(side) ? { [side]: { kind: 'person' as const, person } } : {};
  return {
    ...newGameSession({
      id: 'race-1',
      creator: 'alice',
      position: definition.registration.rules.initial(),
      sides,
    }),
    ...extra('red', 'carol'),
    ...extra('blue', 'dave'),
    black:
      local === 'players'
        ? { kind: 'local' as const, person: '' }
        : local
          ? { kind: 'bot' as const, person: '' }
          : { kind: 'person' as const, person: 'bob' },
    ready: [...sides],
    status: 'active' as const,
    startedAt: 0,
    turnStartedAt: 0,
  };
}

type LiveGame = ReturnType<typeof liveGame>;

function liveMatchState(
  game: LiveGame,
  sides: LiveSides,
  definition: GameRegistration
) {
  return {
    [MATCH_GAME_KEY]: {
      id: game.id,
      white_id: 'alice',
      black_id: 'bob',
      ...(sides.includes('red') ? { red_id: 'carol' } : {}),
      ...(sides.includes('blue') ? { blue_id: 'dave' } : {}),
      fen: game.fen,
      pgn: '',
      revision: 0,
      turn: definition.turnGame === undefined ? '' : 'alice',
      outcome: 'ongoing' as const,
      reason: null,
      paused_at_ms: null,
    },
  };
}

function liveModule(parts: {
  readonly base: ReturnType<typeof liveBaseModule>;
  readonly definition: GameRegistration;
  readonly game: LiveGame;
  readonly sides: LiveSides;
  readonly matched: boolean;
}) {
  const { base, definition, game, sides, matched } = parts;
  return {
    ...base,
    commands: {
      ...base.commands,
      initialState: (): RoomState => ({
        ...base.commands.initialState(),
        ...(matched ? liveMatchState(game, sides, definition) : {}),
        ...GamesRoomAttr.selected(definition.id),
        ...SpaceMembersRoomAttr.seats({
          alice: { joinedAt: '2026-10-23' },
          bob: { joinedAt: '2026-10-23' },
          carol: { joinedAt: '2026-10-23' },
          dave: { joinedAt: '2026-10-23' },
          eve: { joinedAt: '2026-10-23' },
        }),
        ...GameSessionsAttr({ current: game, history: [] }),
      }),
    },
  };
}

function liveRaceRoomSetup(
  local: boolean | 'players',
  definition: GameRegistration,
  matched: boolean,
  restored:
    | { readonly storage: InMemoryRoomStorage; readonly at: number }
    | undefined
) {
  const time = createHarnessClock();
  time.clock.advance(restored?.at ?? 0);
  const base = liveBaseModule(definition, matched, time);
  const sides = gameSides(definition.registration.rules);
  const game = liveGame(definition, sides, local);
  const errors: unknown[] = [];
  return {
    time,
    topic: matched ? matchRoomTopic('race-1') : 'space:race',
    module: liveModule({ base, definition, game, sides, matched }),
    storage: restored?.storage ?? new InMemoryRoomStorage(),
    errors,
    nextId: counter(),
    matched,
    definition,
    sourceStates: new Map<string, RoomState>(),
  };
}

type LiveSetup = ReturnType<typeof liveRaceRoomSetup>;

async function startLiveServer(setup: LiveSetup) {
  const { time, topic, module, storage, errors, nextId, definition } = setup;
  const schedules = createTimerScheduleStack({
    ...time,
    topic,
    createId: () => `wake-${nextId()}`,
  });
  const server = new RoomServer({
    topic,
    module,
    storage,
    readRoom: async (sourceTopic) => setup.sourceStates.get(sourceTopic) ?? {},
    ...time,
    authorize: createSpaceRoomAuthorizer([definition]),
    effectHandlers: [schedules.handler],
    onError: (error) => errors.push(error),
  });
  schedules.bindInject((command) => server.injectCommand(command));
  await server.hydrateFromStorage();
  return { server, schedules };
}

function deviceGrants(identity: string, matched: boolean) {
  return [
    PERMISSION.spacesParticipate,
    ...GAME_SESSION_GRANT_KEYS,
    ...(identity === 'alice'
      ? [PERMISSION.spacesSelectGame, PERMISSION.spacesRunRoom]
      : []),
    ...(matched
      ? [
          PERMISSION.gameMultiplayerWatch,
          ...(identity === 'eve' ? [] : [PERMISSION.gameMultiplayerPlay]),
        ]
      : []),
  ];
}

type LiveServer = Awaited<ReturnType<typeof startLiveServer>>['server'];

async function settleDevices(
  transports: ReadonlyMap<string, LoopbackRoomTransport>,
  server: LiveServer
): Promise<void> {
  for (const transport of transports.values()) await transport.flush();
  await server.readCommittedState();
  await server.readCommittedState();
  await server.readCommittedState();
}

function deviceCommands(identity: string, device: string, setup: LiveSetup) {
  return (state: RoomState, message: Message) => {
    if (setup.matched && SubmitSimulationInput.is(message)) {
      const control = SpaceDeviceControlAttr.controls.from(
        setup.sourceStates.get(`space:${identity}`) ?? {}
      )[identity];
      return SubmitMatchSimulationInput({
        spaceId: identity,
        clientId: device,
        token: control?.token ?? '',
        input: message,
      });
    }
    if (
      setup.matched ||
      UseSpaceDevice.is(message) ||
      isSpaceDevicePassiveCommand(message)
    )
      return message;
    const control = SpaceDeviceControlAttr.controls.from(state)[identity];
    return control === undefined
      ? message
      : SpaceDeviceCommand({
          clientId: device,
          token: control.token,
          command: message,
        });
  };
}

function clientModule(
  module: LiveSetup['module'],
  clientId: string
): LiveSetup['module'] {
  return {
    ...module,
    commands: {
      ...module.commands,
      handleCommand: (state, command, actor) =>
        module.commands.handleCommand(state, { ...command, clientId }, actor),
    },
  };
}

function connectDevices(
  setup: LiveSetup,
  live: Awaited<ReturnType<typeof startLiveServer>>
) {
  const { time, topic, module, errors, nextId, matched } = setup;
  const { server } = live;
  const clients = new Map<
    string,
    RoomClient<RoomState, Message, Message, string>
  >();
  const transports = new Map<string, LoopbackRoomTransport>();
  const settle = () => settleDevices(transports, server);
  const connect = async (
    identity: string,
    clientStorage: ClientRoomStorage = new InMemoryClientStorage(),
    device: string = identity
  ) => {
    ensureSourceSpace(setup, identity, device);
    const transport = new LoopbackRoomTransport({
      server,
      connectionId: device,
      identity,
      clientId: device,
      grants: deviceGrants(identity, matched),
    });
    const localSchedules = createTimerScheduleStack({
      ...time,
      topic,
      createId: () => `local-wake-${nextId()}`,
    });
    const prepare = deviceCommands(identity, device, setup);
    const room = await RoomClient.open({
      topic,
      module: clientModule(module, device),
      identity,
      prepareCommand: prepare,
      prepareSignal: prepare,
      storage: clientStorage,
      transport,
      ...time,
      createId: () => `client-${nextId()}`,
      onError: (error) => errors.push(error),
      effectHandlers: [localSchedules.handler],
      onDestroy: localSchedules.dispose,
    });
    localSchedules.bindInject(({ payload }) => void room.dispatch(payload));
    await room.untilSynced();
    clients.set(device, room);
    transports.set(device, transport);
    await settle();
    return room;
  };
  const advance = async (ticks: number) => {
    for (let index = 0; index < ticks; index++) {
      time.clock.advance(1000 / 60);
      await settle();
    }
  };
  return { clients, transports, connect, settle, advance };
}

export async function liveSessionRoom(
  local: boolean | 'players' = false,
  definition: GameRegistration = continuousRaceGame,
  matched = false,
  restored?: { readonly storage: InMemoryRoomStorage; readonly at: number }
) {
  const setup = liveRaceRoomSetup(local, definition, matched, restored);
  const live = await startLiveServer(setup);
  const { server, schedules } = live;
  const devices = connectDevices(setup, live);
  return {
    ...setup.time,
    server,
    storage: setup.storage,
    sourceStates: setup.sourceStates,
    module: setup.module,
    errors: setup.errors,
    ...devices,
    refusal: (snapshot: RoomState) =>
      String(RoomMetaAttr.lastError.from(snapshot)?.['reason'] ?? ''),
    current: () =>
      present(
        GameSessionsAttr.from(server.getCommittedState()).current,
        'GameSessionsAttr.from(server.getCommittedState()).current'
      ),
    match: () =>
      present(
        matchRoomGame(server.getCommittedState()),
        'matchRoomGame(server.getCommittedState())'
      ),
    dispose: () => {
      for (const room of devices.clients.values()) room.destroy();
      server.dispose();
      schedules.dispose();
    },
  };
}

function ensureSourceSpace(setup: LiveSetup, identity: string, device: string) {
  if (setup.matched && !setup.sourceStates.has(`space:${identity}`))
    setup.sourceStates.set(`space:${identity}`, {
      ...SpaceMembersRoomAttr.hostMemberId(identity),
      ...SpaceDeviceControlAttr.controls({
        [identity]: { clientId: device, token: `initial:${device}` },
      }),
      ...SpaceDeviceControlAttr.roster([{ id: identity, clientId: device }]),
      ...SpaceMembersRoomAttr.seats({ [identity]: { joinedAt: '2026-10-23' } }),
    });
}
