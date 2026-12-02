import { expect, test } from 'bun:test';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { openDueWork } from './due-work-fixture';

test('deliveries are claimed oldest first, and by id among those due together', async () => {
  // regression: outbox-claim-order-unstable-among-equal-due-times
  const h = await openDueWork();
  try {
    for (const id of ['c', 'a', 'b', 'z']) await h.append({ id });
    await h.delivery({ eventId: 'c' });
    await h.delivery({ eventId: 'a' });
    await h.delivery({ eventId: 'b' });
    await h.delivery({ eventId: 'z', at: -1 });
    h.register(['ping-worker']);

    await drainOutbox({ ...h.deps, limit: 2 });
    expect(h.attempts).toEqual(['z:ping-worker', 'a:ping-worker']);

    await drainOutbox({ ...h.deps, limit: 2 });
    expect(h.attempts).toEqual([
      'z:ping-worker',
      'a:ping-worker',
      'b:ping-worker',
      'c:ping-worker',
    ]);
  } finally {
    await h.db.disconnect();
  }
});
