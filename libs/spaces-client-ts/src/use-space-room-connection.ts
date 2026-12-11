import type { ConfigService } from '@libs/auth-shared-ts/config-service-types';
import type { SpaceRoomConnectionBootstrap } from '@libs/spaces-device-shared-ts/space-room-connection-bootstrap';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { useSyncEngineInstance } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { useCreateId, useRandom } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, untrack } from 'solid-js';
import { SpaceRoomFactory } from './create-space-room';
import { useCreateRoomTransport } from './room-transport-factory';
import {
  admissionLanded,
  type SpaceAdmissionsInFlight,
  useSpaceAdmissionsInFlight,
} from './space-admissions-in-flight';
import { useSpaceModule } from './space-module-context';
import { createSpaceRoomSession } from './space-room-session';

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

export type UseSpaceRoomConnectionArgs = {
  bootstrap: Accessor<SpaceRoomConnectionBootstrap | null>;
  clientId: Accessor<string>;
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
  spaceId: string;
  sessionToken: Accessor<string | null>;
  getFreshToken: () => Promise<string | null>;
  engine: ReturnType<typeof useSyncEngineInstance>;
  admissions: SpaceAdmissionsInFlight | null;
  timers: Timers;
}): () => Promise<string | null> {
  return async () => {
    await waitForSpaceAdmission(
      args.engine,
      args.admissions,
      args.spaceId,
      args.timers
    );
    let fresh: string | null = null;
    try {
      fresh = await raceFreshToken(args.timers, args.getFreshToken);
    } catch {
      fresh = null;
    }
    return normalizeSessionToken(fresh ?? untrack(args.sessionToken));
  };
}

export function useSpaceRoomConnection(args: UseSpaceRoomConnectionArgs) {
  const deps = useSpaceRoomConnectionDeps();
  const factory = new SpaceRoomFactory(deps.clock, deps.timers, deps.createId);
  return createSpaceRoomSession({
    session: args.bootstrap,
    clientId: args.clientId,
    open: (session, transport) =>
      factory.create({
        spaceId: session.spaceId,
        hostsSpace: session.hostsSpace,
        myId: session.myId,
        kv: args.kv,
        module: deps.module,
        transport,
        clientId: args.clientId,
        onError: (error) => {
          deps.logger.warn('The space room refused or failed a command', {
            spaceId: session.spaceId,
            error,
          });
        },
      }),
    transportFor: (session, clientId) =>
      deps.createTransport({
        topic: `space:${session.spaceId}`,
        module: deps.module.name,
        identity: session.myId,
        installId: session.installId,
        clientId,
        apiUrl: args.configService.getApiUrl(),
        clock: deps.clock,
        timers: deps.timers,
        random: deps.random,
        getSessionToken: sessionTokenReader({
          spaceId: session.spaceId,
          sessionToken: args.sessionToken,
          getFreshToken: args.getFreshToken,
          timers: deps.timers,
          admissions: deps.admissions,
          engine: deps.engine,
        }),
      }),
    logger: deps.logger,
  });
}
