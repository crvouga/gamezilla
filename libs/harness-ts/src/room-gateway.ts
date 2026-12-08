import { API_PATH_PREFIX } from '@libs/app-root-shared-ts/auth-provider';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import {
  ANON_ID_HEADER,
  SessionAuth,
} from '@libs/auth-shared-ts/session-middleware';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { composeRoomGrants } from '@libs/sub-shared-ts/compose-server';
import { HARNESS_SERVER_URL } from '@libs/sub-shared-ts/harness-constants';
import type { AuthProviderModule } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SecretStore } from '@pkgs/secret-store-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { isUuid } from '@pkgs/uuid-shared-ts/uuid';
import type {
  HarnessComposition,
  HarnessRoomGateway,
  ResolvedHarnessRoomActor,
} from './composition';
import type { HarnessSql } from './sql-types';

async function openGatewaySessionAuth(args: {
  readonly auth: AuthProviderModule;
  readonly secrets: SecretStore;
  readonly serverSql: HarnessSql;
  readonly clock: Clock;
  readonly createId: CreateId;
}): Promise<SessionAuth> {
  const provider = await args.auth.create({
    readSecret: async (name) => {
      const value = (await args.secrets.getOptional(name))?.readSecretValue();
      const trimmed = typeof value === 'string' ? value.trim() : '';
      return trimmed.length > 0 ? trimmed : null;
    },
    isProduction: false,
    apiOrigin: HARNESS_SERVER_URL,
    apiPathPrefix: API_PATH_PREFIX,
    clientOrigins: [HARNESS_SERVER_URL],
    clientSchemes: [PRODUCT.external.deepLinkScheme],
    clock: args.clock,
    createId: args.createId,
    http: {
      fetch: () =>
        Promise.reject(
          new Error('room gateway auth verification does not make HTTP calls')
        ),
    },
    getSql: () => args.serverSql.sqlClient,
    onUserChanged: () => Promise.resolve(() => Promise.resolve(undefined)),
    onProviderTokenReleased: () => Promise.resolve(undefined),
  });
  return new SessionAuth(provider.server, {
    clock: args.clock,
    createId: args.createId,
  });
}

async function tryResolveAccountId(args: {
  readonly anonId: string;
  readonly bearer: string | null;
  readonly serverSql: HarnessSql;
  readonly getSessionAuth: () => Promise<SessionAuth>;
}): Promise<string | null> {
  try {
    const sessionAuth = await args.getSessionAuth();
    const headers = new Headers({ [ANON_ID_HEADER]: args.anonId });
    if (args.bearer !== null)
      headers.set('Authorization', `Bearer ${args.bearer}`);
    const claims = await sessionAuth.resolveAuthContext(
      args.serverSql.sqlClient,
      new Request(`${HARNESS_SERVER_URL}/api/room`, { headers })
    );
    return appAuth(claims)?.accountId ?? null;
  } catch {
    return null;
  }
}

async function resolveGatewayActor(args: {
  readonly token: string | null;
  readonly deviceId: string;
  readonly serverSql: HarnessSql;
  readonly createId: CreateId;
  readonly getSessionAuth: () => Promise<SessionAuth>;
}): Promise<ResolvedHarnessRoomActor> {
  const anonTrimmed = args.deviceId.trim();
  const anonId = anonTrimmed.length > 0 ? anonTrimmed : null;
  const bearerTrimmed = args.token?.trim() ?? '';
  const bearer = bearerTrimmed.length > 0 ? bearerTrimmed : null;
  if (anonId !== null && isUuid(anonId)) {
    const accountId = await tryResolveAccountId({
      anonId,
      bearer,
      serverSql: args.serverSql,
      getSessionAuth: args.getSessionAuth,
    });
    if (accountId !== null) {
      return {
        memberId: accountId,
        deviceId: anonId,
        accountId,
        sessionUnrecognised: false,
      };
    }
  }
  const deviceId = anonId ?? args.createId();
  return {
    memberId: deviceId,
    deviceId,
    accountId: null,
    sessionUnrecognised: bearer !== null,
  };
}

export function harnessRoomGateway(args: {
  readonly composition: HarnessComposition;
  readonly serverSql: HarnessSql;
  readonly clock: Clock;
  readonly rooms: RoomServicePort;
  readonly createId?: CreateId;
  readonly auth?: AuthProviderModule;
  readonly secrets?: SecretStore;
}): HarnessRoomGateway {
  let grants: ReturnType<typeof composeRoomGrants> | null = null;
  let sessionAuthPromise: Promise<SessionAuth> | null = null;
  const { auth, secrets, createId } = args;
  const resolveActor: HarnessRoomGateway['resolveActor'] =
    auth !== undefined && secrets !== undefined && createId !== undefined
      ? ({ token, deviceId }) =>
          resolveGatewayActor({
            token,
            deviceId,
            serverSql: args.serverSql,
            createId,
            getSessionAuth: () => {
              sessionAuthPromise ??= openGatewaySessionAuth({
                auth,
                secrets,
                serverSql: args.serverSql,
                clock: args.clock,
                createId,
              });
              return sessionAuthPromise;
            },
          })
      : undefined;
  return {
    roomGrants: ({ topic, actor }) => {
      grants ??= composeRoomGrants(
        args.composition.servers({ billing: null, rooms: args.rooms })
      );
      return grants({
        db: args.serverSql.sqlClient,
        topic,
        actor,
        nowMs: args.clock.now(),
      });
    },
    ...(resolveActor === undefined ? {} : { resolveActor }),
  };
}
