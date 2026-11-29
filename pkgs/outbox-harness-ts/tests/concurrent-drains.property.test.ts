import { expect, test } from 'bun:test';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { openDueWork } from './due-work-fixture';

const world = fc
  .record({
    events: fc.integer({ min: 1, max: 8 }),
    first: fc.integer({ min: 1, max: 6 }),
    second: fc.integer({ min: 1, max: 6 }),
    pause: fc.nat({ max: 5 }),
  })
  .map((input) => ({
    ...input,
    // The overlapping drain starts before one of the first drain's deliveries.
    pause: input.pause % Math.min(input.first, input.events),
  }));

test('a drain that starts while another is delivering takes only work nobody has claimed', async () => {
  await assertProperty(
    'overlapping drains never claim the same delivery',
    fc.asyncProperty(world, async (input) => {
      const h = await openDueWork();
      try {
        h.register(['ping-worker']);
        for (let i = 0; i < input.events; i += 1)
          await h.append({ id: `event-${i}`, at: i - input.events });
        const firstAttempts: string[] = [];
        const secondAttempts: string[] = [];
        let commits = 0;
        let second: Awaited<ReturnType<typeof drainOutbox>> | undefined;
        const first = await drainOutbox({
          ...h.deps,
          limit: input.first,
          observeDelivery: (info, run) => {
            firstAttempts.push(info.eventId);
            return run();
          },
          observePhase: async (phase, run) => {
            if (phase === 'outbox-commit' && commits++ === input.pause)
              second = await drainOutbox({
                ...h.deps,
                limit: input.second,
                observeDelivery: (info, run) => {
                  secondAttempts.push(info.eventId);
                  return run();
                },
              });
            return run();
          },
        });
        const claimed = Math.min(input.first, input.events);
        expect(first.processed).toBe(claimed);
        expect(second?.processed).toBe(
          Math.min(input.second, input.events - claimed)
        );
        const attempts = [...firstAttempts, ...secondAttempts];
        expect(new Set(attempts).size).toBe(attempts.length);
        expect(h.seen).toHaveLength(attempts.length);
      } finally {
        await h.db.disconnect();
      }
    })
  );
});
