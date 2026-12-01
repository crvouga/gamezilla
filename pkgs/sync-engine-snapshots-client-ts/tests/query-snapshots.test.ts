import { describe, expect, test } from 'bun:test';
import {
  canonicalJson,
  hashResultSnapshot,
} from '@pkgs/sync-engine-shared-ts/canonical';
import type { SnapshotRow } from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';
import {
  deniedSnapshotWrite,
  entitySnapshotWrite,
  parseStoredResultValue,
  parseStoredSources,
  resultSnapshotWrite,
  storedResultIsIntact,
} from '@pkgs/sync-engine-snapshots-client-ts/query-snapshots';

const wire = {
  value: { finished: 0, won: 0, tags: ['a'] },
  sources: ['games', 'users'],
  sourceAsOf: null,
  period: null,
};

function stored(overrides: Partial<SnapshotRow> = {}): SnapshotRow {
  const write = resultSnapshotWrite({
    scope: 's',
    queryName: 'q',
    retention: 'essential',
    checkpoint: '5',
    hash: hashResultSnapshot(wire),
    result: wire,
    validatedAt: '2026-01-01T00:00:00.000Z',
  });
  return { ...write, last_read_at: null, ...overrides };
}

describe('storedResultIsIntact', () => {
  test('accepts a snapshot whose payload still hashes to its stored hash', () => {
    expect(storedResultIsIntact(stored())).toBe(true);
    expect(stored().bytes).toBe(
      new TextEncoder().encode(canonicalJson(wire.value)).byteLength
    );
  });

  test('refuses a corrupted value, a wrong hash, missing payload and denial markers', () => {
    expect(storedResultIsIntact(stored({ value: '{"finished":' }))).toBe(false);
    expect(storedResultIsIntact(stored({ value: '{"finished":1}' }))).toBe(
      false
    );
    expect(storedResultIsIntact(stored({ hash: 'deadbeef' }))).toBe(false);
    expect(storedResultIsIntact(stored({ hash: null }))).toBe(false);
    expect(storedResultIsIntact(stored({ value: null }))).toBe(false);
    expect(storedResultIsIntact(stored({ sources: '["other"]' }))).toBe(false);
    expect(
      storedResultIsIntact(stored({ source_as_of: '2026-01-01T00:00:00.000Z' }))
    ).toBe(false);
    const denied = deniedSnapshotWrite({
      scope: 's',
      queryName: 'q',
      kind: 'result',
    });
    expect(storedResultIsIntact({ ...denied, last_read_at: null })).toBe(false);
  });
});

describe('parseStoredSources', () => {
  test('reads a JSON string array and tolerates absence and junk', () => {
    expect(parseStoredSources('["a","b"]')).toEqual(['a', 'b']);
    expect(parseStoredSources(null)).toEqual([]);
    expect(parseStoredSources('not json')).toEqual([]);
    expect(parseStoredSources('{"a":1}')).toEqual([]);
    expect(parseStoredSources('["a",1,null]')).toEqual(['a']);
  });
});

describe('snapshot writes', () => {
  test('a result write stores canonical JSON and sorted sources', () => {
    const write = resultSnapshotWrite({
      scope: 's',
      queryName: 'q',
      retention: 'opportunistic',
      checkpoint: '1',
      hash: 'h',
      result: { ...wire, sources: ['z', 'a'] },
      validatedAt: 't',
    });
    expect(write.kind).toBe('result');
    expect(write.state).toBe('present');
    expect(write.sources).toBe('["a","z"]');
    expect(parseStoredResultValue({ ...write, last_read_at: null })).toEqual({
      ok: true,
      value: wire.value,
    });
  });

  test('an entity write carries no payload and a denial clears everything', () => {
    const entity = entitySnapshotWrite({
      scope: 's',
      queryName: 'q',
      checkpoint: '2',
      hash: 'h',
      validatedAt: 't',
    });
    expect(entity.kind).toBe('entities');
    expect(entity.value).toBeNull();
    const denied = deniedSnapshotWrite({
      scope: 's',
      queryName: 'q',
      kind: 'entities',
    });
    expect(denied.state).toBe('denied');
    expect([
      denied.value,
      denied.hash,
      denied.checkpoint,
      denied.sources,
    ]).toEqual([null, null, null, null]);
    expect(parseStoredResultValue({ ...denied, last_read_at: null })).toEqual({
      ok: false,
    });
  });
});
