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

/**
 * Room modules run over wire-level `Message` commands and string identities:
 * the identity is the raw identity header value unless `parseIdentity` maps it.
 */
type AdapterModule<S extends RoomState> = RoomModule<
  S,
  RoomCommandPayload,
  RoomEvent,
  string
>;

export type CreateDurableObjectAdapterOptions<
  S extends RoomState,
  Env = unknown,
> = {
  modules: readonly AdapterModule<S>[];
  identityHeader?: string;
  clientIdHeader?: string;
  parseIdentity?: (raw: string) => string | null;
  grantsHeader?: string;
  authorize?: RoomServerConfig<
    S,
    RoomCommandPayload,
    RoomEvent,
    string
  >['authorize'];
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
  serviceIdentity?: string;
};

function defaultParseIdentity(raw: string): string | null {
  return raw.length === 0 ? null : raw;
}

function defaultCreateStorage(
  state: DurableObjectInstanceState,
  _env: unknown,
  moduleName: RoomModuleName
): RoomStorage {
  return new DurableObjectRoomStorage(state.storage, moduleName);
}

function indexModulesByName<S extends RoomState>(
  modules: readonly AdapterModule<S>[]
): Map<RoomModuleName, AdapterModule<S>> {
  const modulesByName = new Map<RoomModuleName, AdapterModule<S>>();
  for (const mod of modules) {
    const name = assertRoomModuleName(String(mod.name));
    if (modulesByName.has(name)) {
      assert.fail(
        `createDurableObjectAdapter: duplicate module name ${JSON.stringify(name)}`
      );
    }
    modulesByName.set(name, mod);
  }
  return modulesByName;
}

function resolveOptions<S extends RoomState, Env>(
  options: CreateDurableObjectAdapterOptions<S, Env>
): ResolvedAdapterConfig<S, RoomCommandPayload, RoomEvent, string, Env> {
  const { modules } = options;
  assert.nonEmptyArray(
    modules,
    'createDurableObjectAdapter: `modules` must be a non-empty array of RoomModule values'
  );
  return {
    modulesByName: indexModulesByName(modules),
    identityHeader: options.identityHeader ?? DEFAULT_IDENTITY_HEADER,
    clientIdHeader: options.clientIdHeader ?? DEFAULT_CLIENT_ID_HEADER,
    grantsHeader: options.grantsHeader ?? ROOM_GRANTS_HEADER,
    parseIdentity: options.parseIdentity ?? defaultParseIdentity,
    createStorage: options.createStorage ?? defaultCreateStorage,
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

export function createDurableObjectAdapter<S extends RoomState, Env = unknown>(
  options: CreateDurableObjectAdapterOptions<S, Env>
): DurableObjectClass<Env> {
  const config = resolveOptions(options);
  return class RoomDurableObjectAdapter extends RoomDurableObjectAdapterBase<
    S,
    Env
  > {
    constructor(ctx: DurableObjectInstanceState, env: Env) {
      super(ctx, env, config);
    }
  };
}
