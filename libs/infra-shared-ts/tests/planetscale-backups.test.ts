import { describe, expect, test } from 'bun:test';
import { GLOBAL } from '@libs/infra-shared-ts/global';
import {
  authorization,
  type Backup,
  databaseOf,
  FRESH_BACKUP_WINDOW_MS,
  freshBackup,
  parseBackups,
  parseBranchReady,
  recentBackups,
  successfulBackupsUrl,
} from '@libs/infra-shared-ts/planetscale-backups';

const NOW = Date.parse('2026-11-30T12:00:00Z');

function backup(id: string, state: string, startedAt: string | null): Backup {
  return {
    id,
    state,
    startedAtMs: startedAt === null ? null : Date.parse(startedAt),
  };
}

describe('a fresh copy', () => {
  test('the window is 26 hours', () => {
    expect(FRESH_BACKUP_WINDOW_MS).toBe(26 * 3_600_000);
  });

  test('picks the newest successful backup inside the window', () => {
    const picked = freshBackup(
      [
        backup('a', 'success', '2026-11-29T12:30:00Z'),
        backup('b', 'success', '2026-11-30T00:30:00Z'),
        backup('c', 'running', '2026-11-30T11:30:00Z'),
      ],
      NOW
    );
    expect(picked?.id).toBe('b');
  });

  test('a backup that started exactly 26 hours ago still counts', () => {
    expect(
      freshBackup([backup('a', 'success', '2026-11-29T10:00:00Z')], NOW)?.id
    ).toBe('a');
  });

  test('one that started a second earlier does not', () => {
    expect(
      freshBackup([backup('a', 'success', '2026-11-29T09:59:59Z')], NOW)
    ).toBeNull();
  });

  test('failed, canceled, running and unstarted backups are not copies', () => {
    expect(
      freshBackup(
        [
          backup('a', 'failed', '2026-11-30T06:00:00Z'),
          backup('b', 'canceled', '2026-11-30T07:00:00Z'),
          backup('c', 'running', '2026-11-30T08:00:00Z'),
          backup('d', 'success', null),
        ],
        NOW
      )
    ).toBeNull();
  });

  test('no backups is no copy', () => {
    expect(freshBackup([], NOW)).toBeNull();
  });

  test('a backup stamped in the future is not trusted', () => {
    expect(
      freshBackup([backup('a', 'success', '2026-11-30T13:00:00Z')], NOW)
    ).toBeNull();
  });
});

describe('PlanetScale answers', () => {
  test('parses a backup list', () => {
    expect(
      parseBackups({
        type: 'list',
        data: [
          {
            id: 'bk1',
            state: 'success',
            started_at: '2026-11-30T00:00:00.000Z',
            completed_at: '2026-11-30T00:04:00.000Z',
          },
          { id: 'bk2', state: 'pending', started_at: null },
        ],
      })
    ).toEqual([
      {
        id: 'bk1',
        state: 'success',
        startedAtMs: Date.parse('2026-11-30T00:00:00Z'),
      },
      { id: 'bk2', state: 'pending', startedAtMs: null },
    ]);
  });

  test('refuses an answer that is not a backup list', () => {
    expect(() => parseBackups({ message: 'Not Found' })).toThrow();
  });

  test('a branch is ready only when PlanetScale says so', () => {
    expect(parseBranchReady({ name: 'restore-drill', ready: true })).toBe(true);
    expect(parseBranchReady({ name: 'restore-drill', ready: false })).toBe(
      false
    );
    expect(parseBranchReady({ name: 'restore-drill' })).toBe(false);
  });
});

describe('requests', () => {
  const at = { organization: 'acme', database: 'shop-production-pg' };

  test('the database is named as modules/database names it', () => {
    expect(databaseOf({ suffix: 'production' })).toEqual({
      organization: GLOBAL.planetscale.organization,
      database: `${GLOBAL.project}-production-pg`,
    });
  });

  test('asks for successful backups since the window opened', () => {
    expect(
      successfulBackupsUrl({ at, branch: 'main', fromMs: NOW - 3_600_000 })
    ).toBe(
      'https://api.planetscale.com/v1/organizations/acme/databases/shop-production-pg/branches/main/backups?state=success&from=2026-11-30T11%3A00%3A00.000Z&per_page=100'
    );
  });

  test('authenticates with the service token id and token', () => {
    expect(authorization({ id: 'id1', token: 'tok' })).toBe('id1:tok');
  });

  test('reads the live branch with the token and fails on an error answer', async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const ok = await recentBackups({
      at,
      nowMs: NOW,
      token: { id: 'id1', token: 'tok' },
      fetch: (input, init) => {
        seen.push({
          url: String(input),
          auth: new Headers(init?.headers).get('authorization'),
        });
        return Promise.resolve(
          Response.json({
            data: [
              {
                id: 'bk',
                state: 'success',
                started_at: '2026-11-30T00:00:00Z',
              },
            ],
          })
        );
      },
    });
    expect(ok.map((b) => b.id)).toEqual(['bk']);
    expect(seen[0]?.url).toContain('/branches/main/backups?state=success');
    expect(seen[0]?.auth).toBe('id1:tok');
    await expect(
      recentBackups({
        at,
        nowMs: NOW,
        token: { id: 'id1', token: 'bad' },
        fetch: () =>
          Promise.resolve(new Response('unauthorized', { status: 401 })),
      })
    ).rejects.toThrow('PlanetScale answered 401');
  });
});
