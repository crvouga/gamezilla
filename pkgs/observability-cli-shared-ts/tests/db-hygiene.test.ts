import { expect, test } from 'bun:test';
import {
  type DbHygieneSnapshot,
  evaluateDbHygiene,
  formatDbHygieneReport,
} from '@pkgs/observability-cli-shared-ts/db-hygiene';

const HEALTHY_STATEMENTS: DbHygieneSnapshot['statements'] = [
  {
    query_id: '100',
    query: 'SELECT id FROM spaces WHERE host_account_id = $1',
    calls: 50_000,
    total_exec_ms: 80_000,
    mean_exec_ms: 1.6,
    rows: 50_000,
  },
  {
    query_id: '101',
    query: 'SELECT id FROM profile WHERE id = $1',
    calls: 40_000,
    total_exec_ms: 40_000,
    mean_exec_ms: 1.0,
    rows: 40_000,
  },
  {
    query_id: '102',
    query: 'SELECT tablename FROM pg_indexes WHERE schemaname = $1',
    calls: 5,
    total_exec_ms: 50,
    mean_exec_ms: 10,
    rows: 50,
  },
];

const HEALTHY_INDEXES: DbHygieneSnapshot['indexes'] = [
  {
    table_name: 'spaces',
    index_name: 'spaces_pkey',
    is_primary: true,
    is_unique: true,
    is_valid: true,
    predicate: null,
    columns_csv: 'id',
  },
  {
    table_name: 'spaces',
    index_name: 'ix_spaces_active',
    is_primary: false,
    is_unique: false,
    is_valid: true,
    predicate: '((deleted_at IS NULL) AND (ended_at IS NULL))',
    columns_csv: 'updated_at',
  },
];

function healthySnapshot(): DbHygieneSnapshot {
  return {
    statementsAvailable: true,
    statements: HEALTHY_STATEMENTS,
    indexes: HEALTHY_INDEXES,
    indexUsage: [
      {
        table_name: 'spaces',
        index_name: 'ix_spaces_active',
        idx_scan: 10_000,
        index_bytes: 2 * 1024 * 1024,
      },
    ],
    tableScans: [
      {
        table_name: 'spaces',
        seq_scan: 10,
        seq_tup_read: 500,
        idx_scan: 10_000,
        n_live_tup: 5_000,
      },
    ],
  };
}

test('healthy database snapshot passes with zero findings', () => {
  const report = evaluateDbHygiene(healthySnapshot());
  expect(report.ok).toBe(true);
  expect(report.findings).toEqual([]);
  expect(formatDbHygieneReport(report)).toContain('Status: PASS');
});

test('flags catalog introspection storm and dominant slow app queries', () => {
  const report = evaluateDbHygiene({
    ...healthySnapshot(),
    statements: [
      {
        query_id: '0',
        query: 'SELECT id FROM profile WHERE id = $1',
        calls: 100_000,
        total_exec_ms: 100_000,
        mean_exec_ms: 1.0,
        rows: 100_000,
      },
      {
        query_id: '1',
        query: 'SELECT indexname FROM pg_indexes WHERE tablename = $1',
        calls: 20_000,
        total_exec_ms: 40_000,
        mean_exec_ms: 2.0,
        rows: 100_000,
      },
      {
        query_id: '2',
        query: 'SELECT * FROM spaces WHERE ended_at IS NULL',
        calls: 1_000,
        total_exec_ms: 70_000,
        mean_exec_ms: 70.0,
        rows: 50_000,
      },
      {
        query_id: '3',
        query: 'SELECT * FROM chess_puzzles WHERE themes LIKE $1',
        calls: 150,
        total_exec_ms: 37_500,
        mean_exec_ms: 250.0,
        rows: 1_500,
      },
    ],
  });
  expect(report.ok).toBe(false);
  expect(report.findings.map((f) => f.kind)).toEqual([
    'catalog_query_share',
    'dominant_slow_query',
    'severe_mean_latency',
  ]);
  expect(formatDbHygieneReport(report)).toContain('Status: FAIL (3 findings)');
});

test('flags invalid indexes, prefix-duplicate indexes, unused large indexes, and hot seq scans', () => {
  const report = evaluateDbHygiene({
    ...healthySnapshot(),
    indexes: [
      ...healthySnapshot().indexes,
      {
        table_name: 'friends_requests',
        index_name: 'ix_fr_broken',
        is_primary: false,
        is_unique: false,
        is_valid: false,
        predicate: null,
        columns_csv: 'from_user_id',
      },
      {
        table_name: 'friends_requests',
        index_name: 'ix_fr_narrow',
        is_primary: false,
        is_unique: false,
        is_valid: true,
        predicate: null,
        columns_csv: 'from_user_id',
      },
      {
        table_name: 'friends_requests',
        index_name: 'ix_fr_wide',
        is_primary: false,
        is_unique: false,
        is_valid: true,
        predicate: null,
        columns_csv: 'from_user_id,to_user_id',
      },
    ],
    indexUsage: [
      ...healthySnapshot().indexUsage,
      {
        table_name: 'chess_puzzles',
        index_name: 'ix_dead_huge',
        idx_scan: 0,
        index_bytes: 12 * 1024 * 1024,
      },
    ],
    tableScans: [
      {
        table_name: 'spaces',
        seq_scan: 500,
        seq_tup_read: 1_500_000,
        idx_scan: 100,
        n_live_tup: 3_000,
      },
    ],
  });
  expect(report.ok).toBe(false);
  expect(report.findings.map((f) => f.kind)).toEqual([
    'invalid_index',
    'redundant_index',
    'unused_large_index',
    'excessive_seq_scan',
  ]);
});

test('flags unavailable pg_stat_statements and avoids unused-index false alarms on idle DBs', () => {
  const unavailable = evaluateDbHygiene({
    ...healthySnapshot(),
    statementsAvailable: false,
    statementsNote: 'permission denied',
  });
  expect(unavailable.findings.map((f) => f.kind)).toEqual([
    'pg_stat_statements_unavailable',
  ]);

  const idle = evaluateDbHygiene({
    statementsAvailable: true,
    statements: [],
    indexes: [],
    indexUsage: [
      {
        table_name: 'chess_puzzles',
        index_name: 'ix_fresh',
        idx_scan: 0,
        index_bytes: 20 * 1024 * 1024,
      },
    ],
    tableScans: [
      {
        table_name: 'chess_puzzles',
        seq_scan: 2,
        seq_tup_read: 20,
        idx_scan: 0,
        n_live_tup: 5_000,
      },
    ],
  });
  expect(idle.ok).toBe(true);
});
