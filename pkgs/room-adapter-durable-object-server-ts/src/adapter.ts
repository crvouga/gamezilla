import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { ResolvedAdapterConfig } from '@pkgs/room-adapter-durable-object-shared-ts/adapter-base-types';
import { DurableObjectRoomStorage } from '@pkgs/room-adapter-durable-object-shared-ts/storage';
import type {
  DurableObjectClass,
  DurableObjectInstanceState,
  DurableObjectTelemetry,
} from '@pkgs/room-adapter-durable-object-shared-ts/types';
import { ROOM_GRANTS_HEADER } from '@pkgs/room-root-server-ts/grants-header';
import type { RoomEffectHandler } from '@pkgs/room-root-shared-ts/handler';
import type { RoomServerConfig } from '@pkgs/room-root-shared-ts/room-server-types';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type {
  RoomCommandPayload,
  RoomEvent,
  RoomModule,
  RoomModuleName,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import { RoomDurableObjectAdapterBase } from './adapter-base';

const DEFAULT_IDENTITY_HEADER = 'x-actor-id' as const;
const DEFAULT_CLIENT_ID_HEADER = 'x-actor-client-id' as const;

export type CreateDurableObjectAdapterOptions<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
  Env = unknown,
> = {
  modules: readonly RoomModule<S, C, E, Identity>[];
  identityHeader?: string;
  clientIdHeader?: string;
  parseIdentity?: (raw: string) => Identity | null;
  grantsHeader?: string;
  authorize?: RoomServerConfig<S, C, E, Identity>['authorize'];
  ready?: () => Promise<void>;
  createStorage?: (
    state: DurableObjectInstanceState,
    env: Env,
    moduleName: RoomModuleName
  ) => RoomStorage;
  clock: Clock;
  timers?: Timers;
  createId: CreateId;
  effectHandlers?: readonly RoomEffectHandler[];
  telemetry: (env: Env) => DurableObjectTelemetry;
  serviceIdentity?: Identity;
};

function defaultParseIdentity<Identity>(raw: string): Identity | null {
  if (raw.length === 0) return null;
  return raw as unknown as Identity;
}

function resolveOptions<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
  Env,
>(
  options: CreateDurableObjectAdapterOptions<S, C, E, Identity, Env>
): ResolvedAdapterConfig<S, C, E, Identity, Env> {
  const { modules } = options;
  assert.nonEmptyArray(
    modules,
    'createDurableObjectAdapter: `modules` must be a non-empty array of RoomModule values'
  );
  const seen = new Set<RoomModuleName>();
  const modulesByName = new Map<
    RoomModuleName,
    RoomModule<S, C, E, Identity>
  >();
  for (const mod of modules) {
    const name = assertRoomModuleName(String(mod.name));
    if (seen.has(name)) {
      assert.fail(
        `createDurableObjectAdapter: duplicate module name ${JSON.stringify(name)}`
      );
    }
    seen.add(name);
    modulesByName.set(name, mod);
  }
  return {
    modulesByName,
    identityHeader: options.identityHeader ?? DEFAULT_IDENTITY_HEADER,
    clientIdHeader: options.clientIdHeader ?? DEFAULT_CLIENT_ID_HEADER,
    grantsHeader: options.grantsHeader ?? ROOM_GRANTS_HEADER,
    parseIdentity: options.parseIdentity ?? defaultParseIdentity<Identity>,
    createStorage:
      options.createStorage ??
      ((state, _env, moduleName) =>
        new DurableObjectRoomStorage(state.storage, moduleName)),
    clock: options.clock,
    timers: options.timers,
    createId: options.createId,
    authorize: options.authorize,
    ready: options.ready ?? (() => Promise.resolve()),
    effectHandlers: options.effectHandlers ?? [],
    telemetry: options.telemetry,
    serviceIdentity: options.serviceIdentity ?? null,
  };
}

export function createDurableObjectAdapter<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
  Identity,
  Env = unknown,
>(
  options: CreateDurableObjectAdapterOptions<S, C, E, Identity, Env>
): DurableObjectClass<Env> {
  const config = resolveOptions(options);
  return class RoomDurableObjectAdapter extends RoomDurableObjectAdapterBase<
    S,
    C,
    E,
    Identity,
    Env
  > {
    constructor(ctx: DurableObjectInstanceState, env: Env) {
      super(ctx, env, config);
    }
  };
}
