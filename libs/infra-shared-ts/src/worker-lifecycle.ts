import type { EnvFile } from './env-file';

export const ROOM_CLASS = 'RoomServerDurableObject';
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
  if (target !== undefined) return [{ tag: ROOM_MIGRATION_TAG }];
  if (source !== undefined) {
    return [
      {
        tag: ROOM_MIGRATION_TAG,
        transferred_classes: [
          { from: ROOM_CLASS, from_script: source.script, to: ROOM_CLASS },
        ],
      },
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
  return [{ tag: ROOM_MIGRATION_TAG, new_sqlite_classes: [ROOM_CLASS] }];
}

export function roomMigrations(
  env: EnvFile,
  namespaces: readonly WorkerNamespace[]
): readonly RoomMigration[] {
  const source = namespaces.find(
    (ns) =>
      ns.script === env.worker.transfer_rooms_from && ns.class === ROOM_CLASS
  );
  const target = namespaces.find(
    (ns) => ns.script === env.worker.name && ns.class === ROOM_CLASS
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
    { tag: ROOM_MIGRATION_TAG, new_sqlite_classes: [ROOM_CLASS] },
    {
      tag: ROOM_ARCHIVE_TAG,
      renamed_classes: [{ from: ROOM_CLASS, to: ROOM_ARCHIVE_CLASS }],
    },
    {
      tag: ROOM_TRANSFER_TAG,
      transferred_classes: [
        { from: ROOM_CLASS, from_script: fromScript, to: ROOM_CLASS },
      ],
    },
  ];
}

export const DISPOSABLE_DURABLE_OBJECT_CLASSES: ReadonlySet<string> = new Set([
  'MetricAggregateDurableObject',
]);

export type WorkerDomain = {
  readonly hostname: string;
  readonly service: string;
};

export function assertRoomNamespacePreserved(
  env: EnvFile,
  before: readonly WorkerNamespace[],
  after: readonly WorkerNamespace[]
): void {
  roomMigrations(env, before);
  const source = before.find(
    (ns) =>
      ns.class === ROOM_CLASS && ns.script === env.worker.transfer_rooms_from
  );
  const target = before.find(
    (ns) => ns.class === ROOM_CLASS && ns.script === env.worker.name
  );
  const current = after.find(
    (ns) => ns.class === ROOM_CLASS && ns.script === env.worker.name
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
