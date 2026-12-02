import { runOutboxDrainRound } from '@pkgs/outbox-shared-ts/drain-round';
import { ensureRecurringOutboxEvents } from '@pkgs/outbox-shared-ts/recurring';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import { reconcileConfirmedChanges } from './change-reconciliation';
import { getExternalEventHost } from './external-event-host';
import { getOperationHost } from './operation-host';
import {
  drainAndNotifyOutbox,
  getOutboxConsumerRegistry,
} from './outbox-drain';

type ScheduledRoundArgs = Omit<
  Parameters<typeof drainAndNotifyOutbox>[0],
  'eventIds' | 'causationIds' | 'eventTypes' | 'reconcileSinceMs'
>;

export async function runScheduledOutboxRound(
  args: ScheduledRoundArgs
): Promise<number> {
  const registry = args.consumerRegistry ?? getOutboxConsumerRegistry();
  const round = await runOutboxDrainRound(
    { ...args, registry },
    async ({ reconcileSinceMs }) => {
      await syncOutboxSubscriptions(args.db, { clock: args.clock, registry });
      await ensureRecurringOutboxEvents(args.db, {
        clock: args.clock,
        registry,
      });
      const processed = await drainAndNotifyOutbox({
        ...args,
        consumerRegistry: registry,
        reconcileSinceMs,
      });
      await reconcileConfirmedChanges(args);
      const operations =
        (await getOperationHost()?.runDue(args.db, args.objectStore)) ?? 0;
      const events = (await getExternalEventHost()?.drain(args.db)) ?? 0;
      const settled =
        operations + events > 0
          ? await drainAndNotifyOutbox({
              ...args,
              consumerRegistry: registry,
              reconcileSinceMs,
            })
          : 0;
      return processed + operations + events + settled;
    }
  );
  return round.ran ? round.value : 0;
}
