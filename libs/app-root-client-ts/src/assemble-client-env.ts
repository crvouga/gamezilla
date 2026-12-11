import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { canSubscribeToTopic } from '@libs/sub-shared-ts/sync';
import { createPolicedHaptics } from '@pkgs/device-shared-ts/haptic-policy';
import type { OriginAvailability } from '@pkgs/http-client-shared-ts/origin-availability';
import type { PubSub } from '@pkgs/pubsub-root-shared-ts/interface';
import { setOriginAvailability } from './origin-availability-for-env';

export type AssembleClientEnvArgs = Omit<
  ClientEnv,
  'events' | 'emailSignIn' | 'moderation'
> & {
  readonly events?: PubSub;
  readonly getEvents?: () => PubSub;
  readonly emailSignIn?: boolean;
  readonly isEmailSignIn?: () => boolean;
  readonly originAvailability: OriginAvailability;
  readonly moderation?: ClientEnv['moderation'];
};

function readEventsForEnv(args: AssembleClientEnvArgs): () => PubSub {
  return () => {
    if (args.getEvents !== undefined) return args.getEvents();
    if (args.events !== undefined) return args.events;
    throw new Error('assembleClientEnv: events or getEvents is required');
  };
}

function optionalEnvFields(
  args: AssembleClientEnvArgs
): Partial<
  Pick<
    ClientEnv,
    | 'reconcileIntervalMs'
    | 'resetLocalStorage'
    | 'geolocation'
    | 'emailSignIn'
    | 'shareLink'
    | 'storeBilling'
  >
> {
  return {
    ...(args.reconcileIntervalMs !== undefined && {
      reconcileIntervalMs: args.reconcileIntervalMs,
    }),
    ...(args.resetLocalStorage !== undefined && {
      resetLocalStorage: args.resetLocalStorage,
    }),
    ...(args.geolocation !== undefined && { geolocation: args.geolocation }),
    ...(args.isEmailSignIn === undefined &&
      args.emailSignIn !== undefined && { emailSignIn: args.emailSignIn }),
    ...(args.shareLink !== undefined && { shareLink: args.shareLink }),
    ...(args.storeBilling !== undefined && { storeBilling: args.storeBilling }),
  };
}

function attachEmailSignInGetter(
  env: ClientEnv,
  readEmailSignIn: (() => boolean) | undefined
): void {
  if (readEmailSignIn === undefined) return;
  Object.defineProperty(env, 'emailSignIn', {
    enumerable: true,
    configurable: true,
    get: () => readEmailSignIn(),
  });
}

export function assembleClientEnv(args: AssembleClientEnvArgs): ClientEnv {
  const readEvents = readEventsForEnv(args);
  const env: ClientEnv = {
    motion: args.motion,
    clock: args.clock,
    timers: args.timers,
    frame: args.frame,
    createId: args.createId,
    random: args.random,
    seed: args.seed,
    server: args.server,
    get events() {
      return readEvents();
    },
    createPubSub: args.createPubSub,
    canSubscribe: args.canSubscribe ?? canSubscribeToTopic,
    openSqlClient: args.openSqlClient,
    syncLease: args.syncLease,
    ...(args.sessionIdentity === undefined
      ? {}
      : { sessionIdentity: args.sessionIdentity }),
    kv: args.kv,
    secureStorage: args.secureStorage,
    room: args.room,
    network: args.network,
    lifecycle: args.lifecycle,
    clipboard: args.clipboard,
    haptics: createPolicedHaptics(args.haptics, args.clock),
    audio: args.audio,
    devMenu: args.devMenu,
    objectStore: args.objectStore,
    serverUrl: args.serverUrl,
    origin: args.origin,
    hardReload: args.hardReload,
    createAuthClient: args.createAuthClient,
    openExternalUrl: args.openExternalUrl,
    hostedBillingAvailable: args.hostedBillingAvailable ?? true,
    resolveDatabaseName: args.resolveDatabaseName,
    moderation: args.moderation ?? shippedModerationRules(),
    ...optionalEnvFields(args),
  };
  attachEmailSignInGetter(env, args.isEmailSignIn);
  setOriginAvailability(env, args.originAvailability);
  return env;
}
