import { runOutboxDrainRound } from '@pkgs/outbox-shared-ts/drain-round';
import { syncOutboxSubscriptions } from '@pkgs/outbox-shared-ts/subscriptions';
import {
  drainAndNotifyOutbox,
  getOutboxConsumerRegistry,
} from './outbox-drain';

type ScheduledRoundArgs = Omit<
  Parameters<typeof drainAndNotifyOutbox>[0],
  'eventIds' | 'causationIds' | 'eventTypes'
>;

/**
 * One scheduled outbox round, unless another still holds the schedule. It
 * first records the consumers this release runs, so event writers create
 * their deliveries; the drain then only reconciles recent events.
 */
export async function runScheduledOutboxRound(
  args: ScheduledRoundArgs
): Promise<number> {
  const round = await runOutboxDrainRound(args, async () => {
    await syncOutboxSubscriptions(args.db, {
      clock: args.clock,
      registry: args.consumerRegistry ?? getOutboxConsumerRegistry(),
    });
    return drainAndNotifyOutbox(args);
  });
  return round.ran ? round.value : 0;
}
