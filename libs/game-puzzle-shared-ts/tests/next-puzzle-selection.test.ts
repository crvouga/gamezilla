import { describe, expect, test } from 'bun:test';
import {
  buildPuzzleCandidatesSql,
  buildPuzzleMatchedCountSql,
  capPuzzleCandidateOffset,
  PUZZLE_MIN_PLAYS,
  PUZZLE_MIN_POPULARITY,
  pickPuzzleIdFromPool,
  selectPuzzleCandidates,
} from '@libs/game-puzzle-shared-ts/next-puzzle-selection';

describe('buildPuzzleCandidatesSql', () => {
  test('rating band bounds are present in SQL', () => {
    const query = buildPuzzleCandidatesSql({
      namespace: '',
      rating: 1500,
      halfWindow: 200,
      ownerId: '',
      historyFilter: 'any',
      themes: [],
      currentPuzzleId: null,
    });
    expect(query.sql).toContain('rating >= ?');
    expect(query.sql).toContain('rating <= ?');
    expect(query.values).toEqual([
      PUZZLE_MIN_POPULARITY,
      PUZZLE_MIN_PLAYS,
      1300,
      1700,
      50,
      0,
    ]);
  });

  test('neverSeen excludes interacted puzzles via subquery', () => {
    const query = buildPuzzleCandidatesSql({
      namespace: '',
      rating: 1500,
      halfWindow: 200,
      ownerId: 'user_123',
      historyFilter: 'neverSeen',
      themes: [],
      currentPuzzleId: null,
    });
    const normalized = query.sql.replace(/\s+/g, ' ');
    expect(normalized).toContain(
      'NOT IN ( SELECT puzzle_id FROM chess_puzzle_interactions'
    );
    expect(query.values).toContain('user_123');
  });
});

describe('buildPuzzleCandidatesSql history filters', () => {
  test('seen requires prior interaction', () => {
    const query = buildPuzzleCandidatesSql({
      namespace: '',
      rating: 1500,
      halfWindow: null,
      ownerId: 'user_123',
      historyFilter: 'seen',
      themes: [],
      currentPuzzleId: null,
    });
    const normalized = query.sql.replace(/\s+/g, ' ');
    expect(normalized).toContain(
      'id IN ( SELECT puzzle_id FROM chess_puzzle_interactions'
    );
    expect(normalized).not.toContain('NOT IN');
  });

  test('failed excludes solved puzzles', () => {
    const query = buildPuzzleCandidatesSql({
      namespace: '',
      rating: 1500,
      halfWindow: null,
      ownerId: 'user_123',
      historyFilter: 'failed',
      themes: [],
      currentPuzzleId: null,
    });
    const normalized = query.sql.replace(/\s+/g, ' ');
    expect(normalized).toContain('kind = ?');
    expect(query.values).toContain('solved');
  });

  test('themes add a quoted-id OR filter over the synced array', () => {
    const query = buildPuzzleCandidatesSql({
      namespace: '',
      rating: 1500,
      halfWindow: null,
      ownerId: '',
      historyFilter: 'any',
      themes: ['fork', 'mate'],
      currentPuzzleId: null,
    });
    const normalized = query.sql.replace(/\s+/g, ' ');
    expect(normalized).toContain('instr(themes, ?) > 0 OR instr(themes, ?)');
    expect(query.values).toEqual(
      expect.arrayContaining(['"fork"', '"mate"', 50])
    );
  });
});

describe('buildPuzzleCandidatesSql filters and offsets', () => {
  test('currentPuzzleId adds inequality filter', () => {
    const query = buildPuzzleCandidatesSql({
      namespace: '',
      rating: 1500,
      halfWindow: 200,
      ownerId: 'user_123',
      historyFilter: 'neverSeen',
      themes: [],
      currentPuzzleId: 'puzzle_99',
    });
    expect(query.sql).toContain('id != ?');
    expect(query.values).toContain('puzzle_99');
  });

  test('halfWindow null omits rating bounds (unbounded fallback)', () => {
    const query = buildPuzzleCandidatesSql({
      namespace: '',
      rating: 3000,
      halfWindow: null,
      ownerId: '',
      historyFilter: 'any',
      themes: [],
      currentPuzzleId: null,
      pickOffset: 28,
    });
    expect(query.sql).not.toContain('rating >=');
    expect(query.sql).not.toContain('rating <=');
    expect(query.sql).toContain('ORDER BY ABS(rating - ?)');
    expect(query.values).toEqual([
      PUZZLE_MIN_POPULARITY,
      PUZZLE_MIN_PLAYS,
      3000,
      50,
    ]);
  });
});

describe('capPuzzleCandidateOffset', () => {
  test('clamps past end of small catalog', () => {
    expect(capPuzzleCandidateOffset(71, 50)).toBe(0);
    expect(capPuzzleCandidateOffset(10, 50)).toBe(0);
  });

  test('preserves offset when catalog is large enough', () => {
    expect(capPuzzleCandidateOffset(71, 5000)).toBe(71);
    expect(capPuzzleCandidateOffset(0, 5000)).toBe(0);
  });
});

describe('buildPuzzleMatchedCountSql', () => {
  test('counts with theme filter and no limit', () => {
    const query = buildPuzzleMatchedCountSql({
      namespace: '',
      rating: 1200,
      halfWindow: 400,
      ownerId: 'u1',
      historyFilter: 'neverSeen',
      themes: ['fork'],
      currentPuzzleId: null,
    });
    expect(query.sql).toContain('COUNT(*)');
    expect(query.sql).not.toContain('LIMIT');
    expect(query.values).toContain('"fork"');
  });
});

describe('pickPuzzleIdFromPool', () => {
  test('returns null on empty pool', () => {
    expect(
      pickPuzzleIdFromPool({
        rows: [],
        rating: 1500,
        preferredBand: 100,
        seed: 'anything',
      })
    ).toBe(null);
  });

  test('seeded selection is stable across runs', () => {
    const rows = [
      { id: 'p1', rating: 1500 },
      { id: 'p2', rating: 1500 },
      { id: 'p3', rating: 1500 },
      { id: 'p4', rating: 1500 },
    ];
    const a = pickPuzzleIdFromPool({
      rows,
      rating: 1500,
      preferredBand: 100,
      seed: 'sess-1',
    });
    const b = pickPuzzleIdFromPool({
      rows,
      rating: 1500,
      preferredBand: 100,
      seed: 'sess-1',
    });
    expect(a).toBe(b);
    expect(a).not.toBe(null);
  });
});

describe('selectPuzzleCandidates', () => {
  const banded = { rows: [{ id: 'b', rating: 1500 }], isLoading: false };
  const fallback = { rows: [{ id: 'f', rating: 1900 }], isLoading: false };

  test('prefers the banded page while it has rows', () => {
    expect(selectPuzzleCandidates(banded, fallback)).toBe(banded);
  });

  test('falls back to the unbounded page when the band is empty', () => {
    expect(
      selectPuzzleCandidates({ rows: [], isLoading: false }, fallback)
    ).toBe(fallback);
  });
});
