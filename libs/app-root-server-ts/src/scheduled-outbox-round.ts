import { runOutboxDrainRound } from '@pkgs/outbox-shared-ts/drain-round';
import { ensureRecurringOutboxEvents } from '@pkgs/outbox-shared-ts/recurring';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import { reconcileConfirmedChanges } from './change-reconciliation';
import {
  drainAndNotifyOutbox,
  getOutboxConsumerRegistry,
} from './outbox-drain';

type ScheduledRoundArgs = Omit<
  Parameters<typeof drainAndNotifyOutbox>[0],
  'eventIds' | 'causationIds' | 'eventTypes'
>;

export async function runScheduledOutboxRound(
  args: ScheduledRoundArgs
): Promise<number> {
  const round = await runOutboxDrainRound(args, async () => {
    const registry = args.consumerRegistry ?? getOutboxConsumerRegistry();
    await syncOutboxSubscriptions(args.db, { clock: args.clock, registry });
    await ensureRecurringOutboxEvents(args.db, {
      clock: args.clock,
      registry,
    });
    const processed = await drainAndNotifyOutbox(args);
    await reconcileConfirmedChanges(args);
    return processed;
  });
  return round.ran ? round.value : 0;
}
