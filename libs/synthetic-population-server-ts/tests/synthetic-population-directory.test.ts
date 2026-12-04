import { expect, test } from 'bun:test';
import { readSyntheticPopulationDirectory } from '@libs/synthetic-population-server-ts/synthetic-population-user-directory';
import { present } from '@pkgs/assert-root-shared-ts/present';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { syntheticPopulationFixture } from './synthetic-population-fixture';

test('directory pages are bounded, searchable and independent of worker accounting', async () => {
  const f = await syntheticPopulationFixture(3);
  try {
    await f.controller.claim(f.workers[0]);
    await f.controller.claim(f.workers[0]);
    await f.controller.claim(f.workers[1]);
    const first = await readSyntheticPopulationDirectory(f.db, {
      q: '',
      limit: 1,
    });
    const second = await readSyntheticPopulationDirectory(f.db, {
      q: '',
      limit: 1,
      cursor: first.nextCursor,
    });
    expect(first.users).toHaveLength(1);
    expect(second.users).toHaveLength(1);
    const firstUser = present(first.users[0], 'first directory user');
    const user = present(second.users[0], 'second directory user');
    expect(user.id).not.toBe(firstUser.id);
    expect(firstUser).not.toHaveProperty('email');
    expect(firstUser).not.toHaveProperty('inspection');
    await f.db.run(
      sql`UPDATE population_users SET username = ${'Cedar_100%'} WHERE id = ${user.id}`
    );
    const found = await readSyntheticPopulationDirectory(f.db, {
      q: 'cedar_100%',
    });
    expect(found.users.map((row) => row.id)).toEqual([user.id]);
    const absent = await readSyntheticPopulationDirectory(f.db, {
      q: 'nobody',
    });
    expect(absent.users).toEqual([]);
    expect(absent.nextCursor).toBeNull();
    expect(await f.repo.counts()).toMatchObject({ online: 3 });
    expect(await f.repo.workerAssignments()).toContainEqual({
      worker_id: f.workers[0],
      count: 2,
    });
    expect(await f.repo.workerAssignments()).toContainEqual({
      worker_id: f.workers[1],
      count: 1,
    });
  } finally {
    await f.db.disconnect();
  }
});
