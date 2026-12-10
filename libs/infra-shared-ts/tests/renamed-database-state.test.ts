import { describe, expect, test } from 'bun:test';
import {
  backupHoldsRenamedDatabase,
  lacksProductionBranch,
  parseTofuState,
  restoreRenamedDatabase,
  type TofuState,
} from '../src/renamed-database-state';

const OLD = 'app-production-pg';
const NEW = 'app-production';

function resource(type: string, name: string, database: string, index = false) {
  return {
    module: 'module.database',
    mode: 'managed',
    type,
    name,
    provider: 'provider["registry.opentofu.org/planetscale/planetscale"]',
    instances: [
      {
        ...(index ? { index_key: 0 } : {}),
        schema_version: 0,
        attributes: { id: `${name}-id`, database, password: `${name}-secret` },
      },
    ],
  };
}

function databaseResources(database: string) {
  return [
    resource('planetscale_postgres_branch', 'production', database, true),
    resource('planetscale_postgres_branch_role', 'migrate', database),
    resource('planetscale_postgres_branch_role', 'app', database),
    resource('planetscale_postgres_branch_role', 'obs_read', database),
  ];
}

const hyperdrive = {
  module: 'module.database',
  mode: 'managed',
  type: 'cloudflare_hyperdrive_config',
  name: 'this',
  instances: [{ attributes: { id: 'hd' } }],
};

const backup: TofuState = parseTofuState(
  JSON.stringify({
    version: 4,
    serial: 40,
    lineage: 'lineage',
    resources: [hyperdrive, ...databaseResources(OLD)],
  })
);
const current: TofuState = parseTofuState(
  JSON.stringify({
    version: 4,
    serial: 44,
    lineage: 'lineage',
    resources: [hyperdrive],
  })
);

describe('renamed PlanetScale database state', () => {
  test('restores the branch and its roles under the new name, keeping their passwords', () => {
    expect(lacksProductionBranch(current)).toBe(true);
    expect(backupHoldsRenamedDatabase(backup, NEW)).toBe(true);
    const repaired = restoreRenamedDatabase({
      current,
      backup,
      database: NEW,
    });
    expect(repaired.serial).toBe(45);
    expect(repaired.lineage).toBe('lineage');
    expect(repaired.resources).toEqual([hyperdrive, ...databaseResources(NEW)]);
    expect(lacksProductionBranch(repaired)).toBe(false);
  });

  test('a backup already on the new name is not a repair source', () => {
    const fresh = restoreRenamedDatabase({ current, backup, database: NEW });
    expect(backupHoldsRenamedDatabase(fresh, NEW)).toBe(false);
    expect(backupHoldsRenamedDatabase(current, NEW)).toBe(false);
  });

  test('refuses anything but a clean rename within one lineage', () => {
    expect(() =>
      restoreRenamedDatabase({
        current: { ...current, lineage: 'other' },
        backup,
        database: NEW,
      })
    ).toThrow('another state lineage');
    expect(() =>
      restoreRenamedDatabase({ current: backup, backup, database: NEW })
    ).toThrow('already in state');
    expect(() =>
      restoreRenamedDatabase({
        current,
        backup: { ...backup, resources: backup.resources.slice(0, 3) },
        database: NEW,
      })
    ).toThrow('missing from the backup');
    expect(() =>
      restoreRenamedDatabase({ current, backup, database: OLD })
    ).toThrow('previous name other than');
  });
});
