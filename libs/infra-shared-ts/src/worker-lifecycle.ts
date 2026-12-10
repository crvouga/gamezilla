import {
  adoptedRooms,
  isRoomClass,
  LEGACY_ROOM_CLASS,
  renameHubOnly,
  renameRoomsAndHub,
  transferredRooms,
} from './durable-object-names';
import { type EnvFile, envHostnames } from './env-file';

export const ROOM_MIGRATION_TAG = 'v1-app-room';
export const ROOM_ARCHIVE_CLASS = 'RoomStorageArchive';
export const ROOM_ARCHIVE_TAG = 'v2-app-room-archive';
export const ROOM_TRANSFER_TAG = 'v3-app-room-transfer';

export type WorkerNamespace = {
  readonly id: string;
  readonly script: string;
  readonly class: string;
};

export type RoomMigration = {
  readonly tag: string;
  readonly new_sqlite_classes?: readonly string[];
  readonly renamed_classes?: readonly {
    readonly from: string;
    readonly to: string;
  }[];
  readonly transferred_classes?: readonly {
    readonly from: string;
    readonly from_script: string;
    readonly to: string;
  }[];
};

type RoomResolution = NonNullable<
  EnvFile['worker']['room_namespace_resolution']
>;

function isResolvedLayout(
  env: EnvFile,
  source: WorkerNamespace | undefined,
  target: WorkerNamespace | undefined,
  archive: WorkerNamespace | undefined
): boolean {
  const resolution = env.worker.room_namespace_resolution;
  const pinnedTarget =
    target !== undefined &&
    (target.id === resolution?.source_id ||
      target.id === resolution?.target_id);
  return (
    archive !== undefined ||
    pinnedTarget ||
    (resolution !== undefined && source?.id === resolution.source_id) ||
    (source !== undefined && target !== undefined && source.id !== target.id)
  );
}

function unresolvedRoomMigrations(
  env: EnvFile,
  source: WorkerNamespace | undefined,
  target: WorkerNamespace | undefined
): readonly RoomMigration[] {
  if (target !== undefined) {
    return [adoptedRooms(ROOM_MIGRATION_TAG), renameRoomsAndHub()];
  }
  if (source !== undefined) {
    return [
      transferredRooms(ROOM_MIGRATION_TAG, source.script, source.class),
      renameHubOnly(),
    ];
  }
  if (
    env.protection === 'production' &&
    env.worker.transfer_rooms_from !== undefined
  ) {
    throw new Error(
      'Production room storage is missing: refusing to create a replacement'
    );
  }
  return [adoptedRooms(ROOM_MIGRATION_TAG), renameRoomsAndHub()];
}

export function roomMigrations(
  env: EnvFile,
  namespaces: readonly WorkerNamespace[]
): readonly RoomMigration[] {
  const source = namespaces.find(
    (ns) =>
      ns.script === env.worker.transfer_rooms_from && isRoomClass(ns.class)
  );
  const target = namespaces.find(
    (ns) => ns.script === env.worker.name && isRoomClass(ns.class)
  );
  const archive = namespaces.find(
    (ns) => ns.script === env.worker.name && ns.class === ROOM_ARCHIVE_CLASS
  );
  if (isResolvedLayout(env, source, target, archive)) {
    return resolvedRoomMigrations(env, source, target, archive);
  }
  return unresolvedRoomMigrations(env, source, target);
}

function resolutionMatches(
  resolution: RoomResolution,
  active: WorkerNamespace | undefined,
  retained: WorkerNamespace | undefined
): boolean {
  return (
    resolution.source_id !== resolution.target_id &&
    active?.id === resolution.source_id &&
    retained?.id === resolution.target_id
  );
}

function resolvedRoomMigrations(
  env: EnvFile,
  source: WorkerNamespace | undefined,
  target: WorkerNamespace | undefined,
  archive: WorkerNamespace | undefined
): readonly RoomMigration[] {
  const resolution = env.worker.room_namespace_resolution;
  if (resolution === undefined) {
    throw new Error(
      'Both room namespaces exist: refusing to abandon either one'
    );
  }
  const fromScript = env.worker.transfer_rooms_from;
  const active = source ?? target;
  const retained = archive ?? target;
  const bothKept =
    archive !== undefined && source !== undefined && target !== undefined;
  if (
    fromScript === undefined ||
    bothKept ||
    !resolutionMatches(resolution, active, retained)
  ) {
    throw new Error(
      'Room namespace resolution does not match the live namespace IDs'
    );
  }
  return [
    adoptedRooms(ROOM_MIGRATION_TAG),
    {
      tag: ROOM_ARCHIVE_TAG,
      renamed_classes: [{ from: LEGACY_ROOM_CLASS, to: ROOM_ARCHIVE_CLASS }],
    },
    ...(source === undefined
      ? [adoptedRooms(ROOM_TRANSFER_TAG), renameRoomsAndHub()]
      : [
          transferredRooms(ROOM_TRANSFER_TAG, fromScript, source.class),
          renameHubOnly(),
        ]),
  ];
}

export const DISPOSABLE_DURABLE_OBJECT_CLASSES: ReadonlySet<string> = new Set([
  'MetricAggregateDurableObject',
]);

export type WorkerDomain = {
  readonly hostname: string;
  readonly service: string;
  readonly zone_id: string;
};

export function domainsToMove(
  env: EnvFile,
  domains: readonly WorkerDomain[]
): readonly WorkerDomain[] {
  return envHostnames(env).flatMap((hostname) => {
    const domain = domains.find((item) => item.hostname === hostname);
    if (domain === undefined) {
      throw new Error(
        `${hostname} is not a Worker custom domain yet: apply the edge stack first`
      );
    }
    return domain.service === env.worker.name ? [] : [domain];
  });
}

export function retiredWorker(env: EnvFile): string | undefined {
  const previous = env.worker.transfer_rooms_from;
  return previous === undefined || previous === env.worker.name
    ? undefined
    : previous;
}

export function assertWorkerRetirable(
  script: string,
  namespaces: readonly WorkerNamespace[],
  domains: readonly WorkerDomain[]
): void {
  if (namespaces.some((ns) => ns.script === script && isRoomClass(ns.class))) {
    throw new Error(`${script} still holds room storage: not deleting it`);
  }
  const served = domains.filter((domain) => domain.service === script);
  if (served.length > 0) {
    throw new Error(
      `${script} still serves ${served.map((domain) => domain.hostname).join(', ')}: not deleting it`
    );
  }
}

export function assertRoomNamespacePreserved(
  env: EnvFile,
  before: readonly WorkerNamespace[],
  after: readonly WorkerNamespace[]
): void {
  roomMigrations(env, before);
  const source = before.find(
    (ns) =>
      isRoomClass(ns.class) && ns.script === env.worker.transfer_rooms_from
  );
  const target = before.find(
    (ns) => isRoomClass(ns.class) && ns.script === env.worker.name
  );
  const current = after.find(
    (ns) => isRoomClass(ns.class) && ns.script === env.worker.name
  );
  const previous = source ?? target;
  if (current === undefined || (previous && current.id !== previous.id)) {
    throw new Error(
      'Room namespace was not preserved by the application deployment'
    );
  }
  for (const ns of before) {
    if (
      ns.script !== env.worker.name ||
      ns.id === previous?.id ||
      DISPOSABLE_DURABLE_OBJECT_CLASSES.has(ns.class)
    )
      continue;
    if (
      !after.some(
        (item) => item.id === ns.id && item.script === env.worker.name
      )
    ) {
      throw new Error(
        'Retained room namespace was not preserved by the application deployment'
      );
    }
  }
  roomMigrations(env, after);
}
