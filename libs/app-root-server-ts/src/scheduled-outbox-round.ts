import { runOutboxDrainRound } from '@pkgs/outbox-shared-ts/drain-round';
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
  'eventIds' | 'causationIds' | 'eventTypes'
>;

export async function runScheduledOutboxRound(
  args: ScheduledRoundArgs
): Promise<number> {
  const round = await runOutboxDrainRound(args, async () => {
    await syncOutboxSubscriptions(args.db, {
      clock: args.clock,
      registry: args.consumerRegistry ?? getOutboxConsumerRegistry(),
    });
    const processed = await drainAndNotifyOutbox(args);
    await reconcileConfirmedChanges(args);
    const operations =
      (await getOperationHost()?.runDue(args.db, args.objectStore)) ?? 0;
    const events = (await getExternalEventHost()?.drain(args.db)) ?? 0;
    const settled =
      operations + events > 0 ? await drainAndNotifyOutbox(args) : 0;
    return processed + operations + events + settled;
  });
  return round.ran ? round.value : 0;
}
