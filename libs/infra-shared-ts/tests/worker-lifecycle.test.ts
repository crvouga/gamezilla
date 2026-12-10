import { describe, expect, test } from 'bun:test';
import {
  DURABLE_OBJECT_NAMES_TAG,
  LEGACY_PUBSUB_HUB_CLASS,
  LEGACY_ROOM_CLASS,
  PUBSUB_HUB_CLASS,
  ROOM_CLASS,
} from '@libs/infra-shared-ts/durable-object-names';
import type { EnvFile } from '@libs/infra-shared-ts/env-file';
import { ENV_FILES } from '@libs/infra-shared-ts/envs';
import type {
  WorkerDomain,
  WorkerNamespace,
} from '@libs/infra-shared-ts/worker-lifecycle';
import {
  assertRoomNamespacePreserved,
  assertWorkerRetirable,
  domainsToMove,
  envDomains,
  ROOM_MIGRATION_TAG,
  retiredWorker,
  roomMigrations,
} from '@libs/infra-shared-ts/worker-lifecycle';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const prd = ENV_FILES['prd'];
if (prd === undefined) throw new Error('Environment files missing');
const dev: EnvFile = {
  ...prd,
  env: 'stg',
  protection: 'standard',
  worker: {
    name: 'app-staging',
    transfer_rooms_from: 'app-room-staging',
    admin_account_ids: [],
  },
};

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

const previous = prd.worker.transfer_rooms_from ?? '';
const liveRooms: WorkerNamespace = {
  id: 'live-rooms',
  script: previous,
  class: ROOM_CLASS,
};
const liveHub: WorkerNamespace = {
  id: 'live-hub',
  script: previous,
  class: PUBSUB_HUB_CLASS,
};
const domain = (hostname: string, service: string): WorkerDomain => ({
  hostname,
  service,
  zone_id: 'zone',
});
const hosts = Object.values(prd.hosts).filter((host) => host !== undefined);

const registerRenameTests = (): void => {
  test('a renamed Worker takes over the renamed room class from the Worker it replaces', () => {
    expect(previous).not.toBe(prd.worker.name);
    expect(roomMigrations(prd, [liveRooms, liveHub])).toEqual([
      {
        tag: ROOM_MIGRATION_TAG,
        transferred_classes: [
          { from: ROOM_CLASS, from_script: previous, to: ROOM_CLASS },
        ],
      },
      {
        tag: DURABLE_OBJECT_NAMES_TAG,
        renamed_classes: [
          { from: LEGACY_PUBSUB_HUB_CLASS, to: PUBSUB_HUB_CLASS },
        ],
      },
    ]);
    const moved = { ...liveRooms, script: prd.worker.name };
    assertRoomNamespacePreserved(prd, [liveRooms, liveHub], [moved, liveHub]);
    expect(() =>
      assertRoomNamespacePreserved(
        prd,
        [liveRooms],
        [{ ...moved, id: 'fresh' }]
      )
    ).toThrow('was not preserved');
  });
};

const registerCutoverTests = (): void => {
  test('every hostname still on the replaced Worker moves, and only those', () => {
    const live = hosts.map((host) => domain(host, previous));
    expect(domainsToMove(prd, live)).toEqual(live);
    const [first, ...rest] = hosts;
    if (first === undefined) throw new Error('prd has no hosts');
    const partial = [
      domain(first, prd.worker.name),
      ...rest.map((host) => domain(host, previous)),
    ];
    expect(domainsToMove(prd, partial).map((item) => item.hostname)).toEqual(
      rest
    );
    expect(
      domainsToMove(
        prd,
        hosts.map((host) => domain(host, prd.worker.name))
      )
    ).toEqual([]);
    expect(() => domainsToMove(prd, live.slice(1))).toThrow(
      'apply the edge stack first'
    );
  });

  test('the new Worker claims every hostname at once, even mid-move, and nothing else', () => {
    const [first, ...rest] = hosts;
    if (first === undefined) throw new Error('prd has no hosts');
    const unrelated = domain('other.example.test', 'someone-else');
    const partial = [
      unrelated,
      domain(first, prd.worker.name),
      ...rest.map((host) => domain(host, previous)),
    ];
    expect(envDomains(prd, partial).map((item) => item.hostname)).toEqual(
      hosts
    );
    expect(() => envDomains(prd, [unrelated])).toThrow(
      'apply the edge stack first'
    );
  });

  test('the replaced Worker is deleted only once it holds no rooms and serves no hostname', () => {
    expect(retiredWorker(prd)).toBe(previous);
    expect(
      retiredWorker({
        ...prd,
        worker: { ...prd.worker, transfer_rooms_from: prd.worker.name },
      })
    ).toBeUndefined();
    expect(() => assertWorkerRetirable(previous, [liveHub], [])).not.toThrow();
    expect(() => assertWorkerRetirable(previous, [liveRooms], [])).toThrow(
      'still holds room storage'
    );
    const [first] = hosts;
    if (first === undefined) throw new Error('prd has no hosts');
    expect(() =>
      assertWorkerRetirable(previous, [], [domain(first, previous)])
    ).toThrow(`still serves ${first}`);
  });
};

describe('application Worker storage adoption', () => {
  registerRenameTests();
  registerCutoverTests();
  registerIdentityTests();
  registerMigrationTests();
  registerPreservationTests();
});
