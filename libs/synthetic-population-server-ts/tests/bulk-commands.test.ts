import { expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { syntheticPopulationFixture } from './synthetic-population-fixture';

test('pausing and resuming every Synthetic User changes all of them once per operation', async () => {
  const f = await syntheticPopulationFixture(2);
  try {
    const first = present(
      await f.controller.claim(present(f.workers[0], 'f.workers[0]')),
      '(await f.controller.claim(f.workers[0]!))'
    );
    const second = present(
      await f.controller.claim(present(f.workers[1], 'f.workers[1]')),
      '(await f.controller.claim(f.workers[1]!))'
    );
    const actor = f.createId();
    const pause = { operationId: f.createId(), command: 'pause-all' } as const;
    expect(await f.admin.commandAll(pause, actor)).toBe(true);
    const paused = await f.repo.users();
    expect(paused.map((user) => user.paused)).toEqual([true, true]);
    expect(await f.admin.commandAll(pause, actor)).toBe(true);
    expect(await f.admin.commandAll(pause, f.createId())).toBe(false);
    for (const lease of [first.lease, second.lease])
      expect((await f.sessions.renew(lease))?.paused).toBe(true);
    const resume = {
      operationId: f.createId(),
      command: 'resume-all',
    } as const;
    expect(await f.admin.commandAll(resume, actor)).toBe(true);
    expect((await f.repo.users()).map((user) => user.paused)).toEqual([
      false,
      false,
    ]);
    expect((await f.sessions.renew(first.lease))?.commands).toEqual([]);
  } finally {
    await f.db.disconnect();
  }
});
