import { ownedIndexName } from '@pkgs/db-indexes-root-shared-ts/naming';
import type {
  IndexDefinition,
  IndexInfo,
} from '@pkgs/db-indexes-root-shared-ts/types';
import { HARNESS_STATS_EPOCH } from './db';
import type { SafetyFixture } from './index-safety-fixtures';
import {
  SAFETY_CONFIG,
  SAFETY_INDEX,
  safetyManifest,
} from './index-safety-fixtures';

function ordinaryDefinition(field: string): IndexDefinition {
  return {
    table: 'notes',
    columns: [{ name: field, order: 'asc' }],
    include: ['id'],
    predicate: null,
  };
}

function ordinaryIndex(field: string): IndexInfo {
  const definition = ordinaryDefinition(field);
  return {
    name: ownedIndexName(definition),
    table: 'notes',
    columns: [field],
    include: ['id'],
    predicate: null,
    isUnique: false,
    isPrimary: false,
    isValid: true,
    isOwned: true,
  };
}

export function mixedSafetyFixture(): SafetyFixture {
  const author = ordinaryIndex('user_id');
  const title = ordinaryIndex('title');
  const titleName = ownedIndexName(ordinaryDefinition('title'));
  const body = ordinaryIndex('body');
  const protectedIndex = {
    ...ordinaryIndex('title'),
    name: 'ix_notes_title',
    isOwned: false,
  };
  return {
    seed: {
      tables: [{ name: 'notes', estimatedRows: 50_000 }],
      indexes: [author, title, body, protectedIndex].map((info) => ({
        info,
        scans: 0,
      })),
      metas: [SAFETY_INDEX, titleName].map((name) => ({
        name,
        deprecatedAt: 0,
        usageAtDeprecation: 0,
        usageEpoch: HARNESS_STATS_EPOCH,
        payload: '{}',
      })),
    },
    manifest: safetyManifest(['user_id', 'owner_id']),
    protected: [protectedIndex],
    config: SAFETY_CONFIG,
    fault: 'none',
    missingUsage: false,
  };
}
