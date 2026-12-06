import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import {
  iosLobbyEmptySnapshotCounts,
  iosSnapshotBytes,
  iosSnapshotSpacesEmpty,
} from '../src/ios-lobby-snapshot';

function database(setup: (db: Database) => void): Uint8Array {
  const db = new Database(':memory:');
  setup(db);
  const bytes = db.serialize();
  db.close();
  return bytes;
}

function wideSchema(db: Database): void {
  const columns = Array.from(
    { length: 80 },
    (_, index) => `c${String(index)} TEXT`
  );
  db.run(
    `CREATE TABLE spaces (id TEXT PRIMARY KEY, ${columns.join(', ')}, ended_at TEXT, deleted_at TEXT)`
  );
  for (let index = 0; index < 80; index += 1) {
    db.run(`CREATE TABLE t${String(index)} (id TEXT PRIMARY KEY, note TEXT)`);
  }
}

test('an empty spaces table is an empty lobby', () => {
  const bytes = database((db) => {
    db.run('CREATE TABLE spaces (id TEXT, ended_at TEXT, deleted_at TEXT)');
  });
  expect(iosSnapshotSpacesEmpty(bytes)).toBe(true);
});

test('a saved space is not an empty lobby', () => {
  const bytes = database((db) => {
    db.run('CREATE TABLE spaces (id TEXT, ended_at TEXT, deleted_at TEXT)');
    db.run("INSERT INTO spaces (id) VALUES ('room')");
  });
  expect(iosSnapshotSpacesEmpty(bytes)).toBe(false);
});

test('an ended space stays unknown to the empty fast path', () => {
  const bytes = database((db) => {
    db.run('CREATE TABLE spaces (id TEXT, ended_at TEXT, deleted_at TEXT)');
    db.run("INSERT INTO spaces (id, ended_at) VALUES ('room', '2020-01-01')");
  });
  expect(iosSnapshotSpacesEmpty(bytes)).toBe(false);
});

test('a database without a spaces table stays unknown', () => {
  const bytes = database((db) => {
    db.run('CREATE TABLE notes (id TEXT)');
  });
  expect(iosSnapshotSpacesEmpty(bytes)).toBeNull();
});

test('a wide schema still exposes an empty spaces leaf', () => {
  const bytes = database((db) => {
    wideSchema(db);
  });
  expect(iosSnapshotSpacesEmpty(bytes)).toBe(true);
  expect(iosSnapshotBytes(Buffer.from(bytes).toString('base64'))).toEqual(
    bytes
  );
});

test('a wide schema with a space is not an empty lobby', () => {
  const bytes = database((db) => {
    wideSchema(db);
    db.run("INSERT INTO spaces (id) VALUES ('room')");
  });
  expect(iosSnapshotSpacesEmpty(bytes)).toBe(false);
});

test('many space rows are not painted as an empty lobby', () => {
  const bytes = database((db) => {
    db.run('CREATE TABLE spaces (id TEXT, note TEXT)');
    const insert = db.prepare('INSERT INTO spaces (id, note) VALUES (?, ?)');
    for (let index = 0; index < 400; index += 1) {
      insert.run(`id-${String(index)}`, 'x'.repeat(200));
    }
  });
  expect(iosSnapshotSpacesEmpty(bytes)).not.toBe(true);
});

test('corrupt bytes and a rejected base64 value stay unknown', () => {
  expect(iosSnapshotSpacesEmpty(new Uint8Array([1, 2, 3]))).toBeNull();
  expect(iosSnapshotBytes('')).toBeNull();
  expect(iosSnapshotBytes('not base64!!!')).toBeNull();
});

test('every local snapshot must be an empty spaces table', () => {
  expect(iosLobbyEmptySnapshotCounts([true])).toEqual({ hosted: 0, live: 0 });
  expect(iosLobbyEmptySnapshotCounts([true, true])).toEqual({
    hosted: 0,
    live: 0,
  });
  expect(iosLobbyEmptySnapshotCounts([true, false])).toBeNull();
  expect(iosLobbyEmptySnapshotCounts([null])).toBeNull();
  expect(iosLobbyEmptySnapshotCounts([])).toBeNull();
});
