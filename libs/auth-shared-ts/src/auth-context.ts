import type { AttributeState } from '@pkgs/attribute-shared-ts/attribute';
import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';

const authNs = createAttrNamespace('auth');

function readNonEmptyString(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function readNullableString(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function readBool(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

export const AuthClaimAttr = {
  telemetryPopulation: authNs.text('telemetry-population', (value) =>
    value === 'real' || value === 'synthetic' ? value : 'unknown'
  ),
  deviceId: authNs.text('device-id', readNonEmptyString),
  accountId: authNs.textOrNull('account-id', readNullableString),
  myId: authNs.text('my-id', readNonEmptyString),
  isAnon: authNs.boolean('is-anon', readBool),
  authenticatedAtMs: authNs.numberOrNull('authenticated-at-ms', (v) =>
    typeof v === 'number' && Number.isFinite(v) ? v : null
  ),
} as const;

export type AppAuthContext = Readonly<Record<string, unknown>>;

export type AppClientContext = Readonly<Record<string, unknown>>;

export type AppAuth = {
  readonly synthetic?: boolean;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly myId: string;
  readonly isAnon: boolean;
  readonly authenticatedAtMs: number | null;
};

export function appAuth(
  ctx: Readonly<Record<string, unknown>>
): AppAuth | null {
  const state: AttributeState = ctx;
  const deviceId = AuthClaimAttr.deviceId.from(state);
  if (deviceId === '') return null;
  return {
    ...syntheticClaim(AuthClaimAttr.telemetryPopulation.from(state)),
    deviceId,
    accountId: AuthClaimAttr.accountId.from(state),
    myId: AuthClaimAttr.myId.from(state),
    isAnon: AuthClaimAttr.isAnon.from(state),
    authenticatedAtMs: AuthClaimAttr.authenticatedAtMs.from(state),
  };
}

export function sessionAccountId(auth: AppAuth | null): string | null {
  return auth?.isAnon === false ? auth.accountId : null;
}

export type SyncActor = {
  readonly synthetic?: boolean;
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
  readonly authenticatedAtMs?: number;
};

export function serviceSyncActor(serviceId: string): SyncActor {
  if (serviceId.length === 0) throw new Error('service identity is required');
  return {
    actorId: serviceId,
    deviceId: serviceId,
    accountId: null,
    isAnon: true,
  };
}

export function syncActorOf(auth: AppAuth): SyncActor {
  return {
    ...(auth.synthetic === undefined ? {} : { synthetic: auth.synthetic }),
    actorId: auth.myId,
    deviceId: auth.deviceId,
    accountId: auth.accountId,
    isAnon: auth.isAnon,
    ...(auth.authenticatedAtMs === null
      ? {}
      : { authenticatedAtMs: auth.authenticatedAtMs }),
  };
}

export function accountSyncActor(args: {
  readonly accountId: string;
  readonly deviceId: string;
}): SyncActor {
  return {
    actorId: args.accountId,
    deviceId: args.deviceId,
    accountId: args.accountId,
    isAnon: false,
  };
}

export function localSyncActor(args: {
  readonly accountId: string | null;
  readonly deviceId: string;
  readonly userId: string;
  readonly sessionToken: string | null;
}): SyncActor {
  return {
    actorId: args.accountId ?? args.userId,
    deviceId: args.deviceId,
    accountId: args.accountId,
    isAnon: args.sessionToken === null,
  };
}

export type BuildAppAuthContextArgs = {
  readonly synthetic?: boolean;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly myId: string;
  readonly isAnon?: boolean;
  readonly authenticatedAtMs?: number;
};

export function buildAppAuthContext(
  args: BuildAppAuthContextArgs
): AppAuthContext {
  return {
    ...(args.synthetic === undefined
      ? {}
      : AuthClaimAttr.telemetryPopulation(
          args.synthetic ? 'synthetic' : 'real'
        )),
    ...AuthClaimAttr.deviceId(args.deviceId),
    ...AuthClaimAttr.accountId(args.accountId),
    ...AuthClaimAttr.myId(args.myId),
    ...AuthClaimAttr.isAnon(args.isAnon ?? false),
    ...AuthClaimAttr.authenticatedAtMs(args.authenticatedAtMs ?? null),
  };
}

function syntheticClaim(population: string): { readonly synthetic?: boolean } {
  return population === 'unknown'
    ? {}
    : { synthetic: population === 'synthetic' };
}
