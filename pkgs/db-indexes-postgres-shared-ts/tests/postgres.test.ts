import { describe, expect, test } from 'bun:test';

describe('postgres port contract', () => {
  test('createPostgresPort is exported', async () => {
    const mod = await import(
      '@pkgs/db-indexes-postgres-shared-ts/create-postgres-port'
    );
    expect(typeof mod.createPostgresPort).toBe('function');
  });
});
