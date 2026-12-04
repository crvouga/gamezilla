import type { ConfigService } from '@libs/auth-shared-ts/config-service-types';
import type { SpaceRoomConnectionBootstrap } from '@libs/spaces-shared-ts/space-room-connection-bootstrap';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { RoomClient } from '@pkgs/room-root-client-ts/room-client';
import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useCreateId, useRandom } from '@pkgs/uuid-client-ts/solid';
import type { CreateId, Random } from '@pkgs/uuid-shared-ts/create-id';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';
import type { CreateSpaceRoomResult } from './create-space-room';
import { SpaceRoomFactory } from './create-space-room';
import { useCreateRoomTransport } from './room-transport-factory';
import {
  admissionLanded,
  type SpaceAdmissionsInFlight,
  useSpaceAdmissionsInFlight,
} from './space-admissions-in-flight';
import { useSpaceModule } from './space-module-context';

type SpaceRoom = RoomClient<RoomState, RoomCommandPayload, RoomEvent, string>;

function normalizeSessionToken(t: string | null): string | null {
  if (typeof t !== 'string') return null;
  const trimmed = t.trim();
  return trimmed.length === 0 ? null : trimmed;
}

const FRESH_TOKEN_TIMEOUT_MS = 4_000;

function raceFreshToken(
  timers: Timers,
  getFresh: () => Promise<string | null>
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: string | null): void => {
      if (settled) return;
      settled = true;
      resolve(v);
    };
    const timer = timers.setTimeout(() => done(null), FRESH_TOKEN_TIMEOUT_MS);
    void getFresh()
      .then((t) => {
        timers.clearTimeout(timer);
        done(t);
      })
      .catch(() => {
        timers.clearTimeout(timer);
        done(null);
      });
  });
}

type RoomRefs = {
  roomRef: { current: SpaceRoom | null };
  transportRef: { current: ClientTransport | null };
  setRoom: (room: SpaceRoom | null) => void;
  setTransport: (transport: ClientTransport | null) => void;
};

function destroyRoomPair(refs: RoomRefs): void {
  const room = refs.roomRef.current;
  const transport = refs.transportRef.current;
  refs.roomRef.current = null;
  refs.transportRef.current = null;
  refs.setRoom(null);
  refs.setTransport(null);
  room?.destroy();
  transport?.destroy();
}

type OpenSpaceRoomArgs = {
  bootstrap: SpaceRoomConnectionBootstrap;
  bootstrapKey: string;
  configService: ConfigService;
  kv: Kv;
  module: ReturnType<typeof useSpaceModule>;
  getSessionToken: () => Promise<string | null>;
  createTransport: ReturnType<typeof useCreateRoomTransport>;
  clock: Clock;
  timers: Timers;
  logger: Logger;
  createId: CreateId;
  random: Random;
  refs: RoomRefs;
  connectedKeyRef: { current: string | null };
  openingKeyRef: { current: string | null };
  tearDown: () => void;
};

function commitOpenedRoom(
  args: OpenSpaceRoomArgs,
  nextRoom: SpaceRoom,
  nextTransport: ClientTransport
): void {
  const prevRoom = args.refs.roomRef.current;
  const prevTransport = args.refs.transportRef.current;
  args.refs.roomRef.current = nextRoom;
  args.refs.transportRef.current = nextTransport;
  args.connectedKeyRef.current = args.bootstrapKey;
  args.openingKeyRef.current = null;
  args.refs.setRoom(nextRoom);
  args.refs.setTransport(nextTransport);
  if (prevRoom !== null && prevRoom !== nextRoom) prevRoom.destroy();
  if (prevTransport !== null && prevTransport !== nextTransport) {
    prevTransport.destroy();
  }
}

function clearOpeningKey(args: OpenSpaceRoomArgs): void {
  if (args.openingKeyRef.current === args.bootstrapKey) {
    args.openingKeyRef.current = null;
  }
}

function openSpaceRoom(args: OpenSpaceRoomArgs): () => void {
  let cancelled = false;
  void (async (): Promise<void> => {
    let opened: CreateSpaceRoomResult;
    try {
      opened = await new SpaceRoomFactory(
        args.clock,
        args.timers,
        args.createId,
        args.random
      ).create({
        spaceId: args.bootstrap.spaceId,
        apiUrl: args.configService.getApiUrl(),
        module: args.module,
        kv: args.kv,
        myId: args.bootstrap.myId,
        hostsSpace: args.bootstrap.hostsSpace,
        installId: args.bootstrap.installId,
        clientId: args.bootstrap.clientId,
        getSessionToken: args.getSessionToken,
        createTransport: args.createTransport,
      });
    } catch (cause) {
      args.logger.error('Could not reopen saved space state', { cause });
      clearOpeningKey(args);
      return;
    }
    if (cancelled) {
      clearOpeningKey(args);
      opened.room.destroy();
      opened.transport.destroy();
      return;
    }
    commitOpenedRoom(args, opened.room, opened.transport);
  })();
  return () => {
    cancelled = true;
  };
}

function shouldSkipOpen(args: {
  bootstrapKey: string;
  hasBearerOrAnon: boolean;
  connectedKey: string | null;
  currentRoom: SpaceRoom | null;
}): boolean {
  if (!args.hasBearerOrAnon) return true;
  return args.connectedKey === args.bootstrapKey && args.currentRoom !== null;
}

function beginOpenSpaceRoom(
  args: OpenSpaceRoomArgs & {
    hasBearerOrAnon: boolean;
  }
): () => void {
  if (
    shouldSkipOpen({
      bootstrapKey: args.bootstrapKey,
      hasBearerOrAnon: args.hasBearerOrAnon,
      connectedKey: args.connectedKeyRef.current,
      currentRoom: args.refs.roomRef.current,
    })
  ) {
    return () => {
      args.tearDown();
    };
  }
  if (
    args.connectedKeyRef.current !== null &&
    args.connectedKeyRef.current !== args.bootstrapKey
  ) {
    args.tearDown();
  }
  args.openingKeyRef.current = args.bootstrapKey;
  const stop = openSpaceRoom(args);
  return () => {
    stop();
    args.tearDown();
  };
}

export type UseSpaceRoomConnectionArgs = {
  bootstrap: Accessor<SpaceRoomConnectionBootstrap | null>;
  configService: ConfigService;
  kv: Kv;
  sessionToken: Accessor<string | null>;
  getFreshToken: () => Promise<string | null>;
};

async function waitForSpaceAdmission(
  engine: ReturnType<typeof useSyncEngineInstance>,
  admissions: SpaceAdmissionsInFlight | null,
  spaceId: string,
  timers: Timers
): Promise<void> {
  const mutationId = admissions?.get(spaceId) ?? null;
  if (mutationId === null) return;
  const outcome = await admissionLanded(engine, { mutationId, timers });
  if (outcome === 'pending')
    throw new Error('Space participation is waiting to sync');
  admissions?.forget(spaceId);
  if (outcome === 'rejected')
    throw new Error('Space participation was refused');
}

function createRoomHolder() {
  const [room, setRoom] = createSignal<SpaceRoom | null>(null);
  const [transport, setTransport] = createSignal<ClientTransport | null>(null);
  const refs: RoomRefs = {
    roomRef: { current: null },
    transportRef: { current: null },
    setRoom,
    setTransport,
  };
  return { room, transport, refs };
}

function connectionKeys(
  bootstrap: Accessor<SpaceRoomConnectionBootstrap | null>,
  sessionToken: Accessor<string | null>
) {
  const bootstrapKey = createMemo((): string | null => {
    const current = bootstrap();
    if (current === null) return null;
    return `${current.spaceId}:${current.myId}:${current.installId}:${current.clientId}:${String(current.hostsSpace)}`;
  });
  const hasBearerOrAnon = createMemo(() => {
    const hasBearer = normalizeSessionToken(sessionToken()) !== null;
    const current = bootstrap();
    return hasBearer || (current !== null && current.myId.length > 0);
  });
  return { bootstrapKey, hasBearerOrAnon };
}

function useSpaceRoomConnectionDeps() {
  return {
    module: useSpaceModule(),
    createTransport: useCreateRoomTransport(),
    clock: useClock(),
    logger: useLogger('space-room'),
    timers: useTimers(),
    createId: useCreateId(),
    random: useRandom(),
    engine: useSyncEngineInstance(),
    admissions: useSpaceAdmissionsInFlight(),
  };
}

function sessionTokenReader(args: {
  bootstrap: Accessor<SpaceRoomConnectionBootstrap | null>;
  sessionToken: Accessor<string | null>;
  getFreshToken: () => Promise<string | null>;
  engine: ReturnType<typeof useSyncEngineInstance>;
  admissions: SpaceAdmissionsInFlight | null;
  timers: Timers;
}): () => Promise<string | null> {
  return async () => {
    const spaceId = untrack(() => args.bootstrap())?.spaceId ?? '';
    await waitForSpaceAdmission(
      args.engine,
      args.admissions,
      spaceId,
      args.timers
    );
    let fresh: string | null = null;
    try {
      fresh = await raceFreshToken(args.timers, args.getFreshToken);
    } catch {
      fresh = null;
    }
    return normalizeSessionToken(fresh ?? args.sessionToken());
  };
}

export function useSpaceRoomConnection(args: UseSpaceRoomConnectionArgs): {
  room: Accessor<SpaceRoom | null>;
  transport: Accessor<ClientTransport | null>;
  roomIsCurrent: () => boolean;
} {
  const { bootstrap, configService, kv, sessionToken, getFreshToken } = args;
  const { room, transport, refs } = createRoomHolder();
  const deps = useSpaceRoomConnectionDeps();
  const connectedKeyRef: { current: string | null } = { current: null };
  const openingKeyRef: { current: string | null } = { current: null };

  const tearDown = (): void => {
    connectedKeyRef.current = null;
    openingKeyRef.current = null;
    destroyRoomPair(refs);
  };

  const { bootstrapKey, hasBearerOrAnon } = connectionKeys(
    bootstrap,
    sessionToken
  );

  const getSessionToken = sessionTokenReader({
    bootstrap,
    sessionToken,
    getFreshToken,
    engine: deps.engine,
    admissions: deps.admissions,
    timers: deps.timers,
  });

  createEffect(bootstrapKey, (key) => {
    if (key === null) {
      tearDown();
      return;
    }
    return beginOpenSpaceRoom({
      bootstrap: present(
        untrack(() => bootstrap()),
        'untrack(() => bootstrap())'
      ),
      bootstrapKey: key,
      configService,
      kv,
      module: deps.module,
      hasBearerOrAnon: untrack(() => hasBearerOrAnon()),
      getSessionToken,
      createTransport: deps.createTransport,
      clock: deps.clock,
      timers: deps.timers,
      logger: deps.logger,
      createId: deps.createId,
      random: deps.random,
      refs,
      connectedKeyRef,
      openingKeyRef,
      tearDown,
    });
  });

  const roomIsCurrent = (): boolean =>
    connectedKeyRef.current !== null &&
    connectedKeyRef.current === untrack(bootstrapKey);

  return { room, transport, roomIsCurrent };
}
