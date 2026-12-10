import { describe, expect, test } from 'bun:test';
import {
  DURABLE_OBJECT_NAMES_TAG,
  LEGACY_PUBSUB_HUB_CLASS,
  LEGACY_ROOM_CLASS,
  PUBSUB_HUB_CLASS,
  ROOM_CLASS,
} from '@libs/infra-shared-ts/durable-object-names';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import type { WorkerNamespace } from '@libs/infra-shared-ts/worker-lifecycle';
import {
  assertRoomNamespacePreserved,
  ROOM_MIGRATION_TAG,
  roomMigrations,
} from '@libs/infra-shared-ts/worker-lifecycle';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const configuredDev = ENV_FILES['dev'];
const dev = configuredDev && {
  ...configuredDev,
  worker: {
    name: configuredDev.worker.name,
    transfer_rooms_from: configuredDev.worker.transfer_rooms_from,
    admin_account_ids: configuredDev.worker.admin_account_ids,
  },
};
const prd = ENV_FILES['prd'];
if (dev === undefined || prd === undefined)
  throw new Error('Environment files missing');

const source: WorkerNamespace = {
  id: 'existing-room-data',
  script: dev.worker.transfer_rooms_from ?? '',
  class: LEGACY_ROOM_CLASS,
};
const target = { ...source, script: dev.worker.name };

const RENAME_ROOMS_AND_HUB = {
  tag: DURABLE_OBJECT_NAMES_TAG,
  renamed_classes: [
    { from: LEGACY_ROOM_CLASS, to: ROOM_CLASS },
    { from: LEGACY_PUBSUB_HUB_CLASS, to: PUBSUB_HUB_CLASS },
  ],
};

const registerIdentityTests = (): void => {
  test('any adopted namespace retains its identity through repeated deployments', () => {
    assertProperty(
      'room namespace identity survives adoption and redeployment',
      fc.property(fc.uuid(), (id) => {
        const existing = { ...source, id };
        const adopted = { ...target, id };
        const [initial] = roomMigrations(dev, [existing]);
        if (initial === undefined) throw new Error('Migration missing');
        expect(initial.new_sqlite_classes).toBeUndefined();
        expect(initial.transferred_classes?.[0]?.from_script).toBe(
          existing.script
        );
        assertRoomNamespacePreserved(dev, [existing], [adopted]);
        expect(roomMigrations(dev, [adopted])).toEqual([
          {
            tag: ROOM_MIGRATION_TAG,
            new_sqlite_classes: [LEGACY_ROOM_CLASS],
          },
          RENAME_ROOMS_AND_HUB,
        ]);
        assertRoomNamespacePreserved(dev, [adopted], [adopted]);
      })
    );
  });
};

const registerMigrationTests = (): void => {
  test('transfers the existing namespace under its new name and renames only the hub', () => {
    expect(roomMigrations(dev, [source])).toEqual([
      {
        tag: ROOM_MIGRATION_TAG,
        transferred_classes: [
          {
            from: LEGACY_ROOM_CLASS,
            from_script: source.script,
            to: ROOM_CLASS,
          },
        ],
      },
      {
        tag: DURABLE_OBJECT_NAMES_TAG,
        renamed_classes: [
          { from: LEGACY_PUBSUB_HUB_CLASS, to: PUBSUB_HUB_CLASS },
        ],
      },
    ]);
  });

  test('subsequent deploys keep the adopted namespace and rename it in place', () => {
    expect(roomMigrations(dev, [target])).toEqual([
      { tag: ROOM_MIGRATION_TAG, new_sqlite_classes: [LEGACY_ROOM_CLASS] },
      RENAME_ROOMS_AND_HUB,
    ]);
  });

  test('the adopted namespace is still recognised after its class is renamed', () => {
    const renamed = { ...target, class: ROOM_CLASS };
    expect(roomMigrations(dev, [renamed])).toEqual(
      roomMigrations(dev, [target])
    );
    assertRoomNamespacePreserved(dev, [target], [renamed]);
    assertRoomNamespacePreserved(dev, [renamed], [renamed]);
  });

  test('a rebuilt standard environment creates fresh storage', () => {
    expect(roomMigrations(dev, [])).toEqual([
      {
        tag: ROOM_MIGRATION_TAG,
        new_sqlite_classes: [LEGACY_ROOM_CLASS],
      },
      RENAME_ROOMS_AND_HUB,
    ]);
  });

  test('missing production storage fails closed', () => {
    expect(() => roomMigrations(prd, [])).toThrow(
      'Production room storage is missing'
    );
  });

  test('conflicting namespaces fail instead of abandoning either database', () => {
    expect(() =>
      roomMigrations(dev, [source, { ...target, id: 'other-data' }])
    ).toThrow('Both room namespaces exist');
  });
};

const registerPreservationTests = (): void => {
  test('checks that deployment preserves the exact namespace ID', () => {
    expect(() =>
      assertRoomNamespacePreserved(dev, [source], [target])
    ).not.toThrow();
    expect(() =>
      assertRoomNamespacePreserved(dev, [target], [target])
    ).not.toThrow();
    expect(() => assertRoomNamespacePreserved(dev, [], [target])).not.toThrow();
    expect(() => assertRoomNamespacePreserved(dev, [source], [])).toThrow(
      'was not preserved'
    );
    expect(() =>
      assertRoomNamespacePreserved(
        dev,
        [source],
        [{ ...target, id: 'replacement' }]
      )
    ).toThrow('was not preserved');
  });

  // regression: disposable-namespace-deletion-fails-release
  test('a deleted disposable class may take its namespace with it; any other may not', () => {
    const disposable: WorkerNamespace = {
      id: 'metrics',
      script: dev.worker.name,
      class: 'MetricAggregateDurableObject',
    };
    expect(() =>
      assertRoomNamespacePreserved(dev, [source, disposable], [target])
    ).not.toThrow();
    const hub: WorkerNamespace = {
      ...disposable,
      id: 'hub',
      class: 'PubSubHub',
    };
    expect(() =>
      assertRoomNamespacePreserved(dev, [source, hub], [target])
    ).toThrow('Retained room namespace was not preserved');
  });
};

describe('application Worker storage adoption', () => {
  registerIdentityTests();
  registerMigrationTests();
  registerPreservationTests();
});
