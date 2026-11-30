import type { MutationSettlement, MutationVerdict } from './mutation-status';
import {
  mutationSettlementQuery,
  readMutationSettlement,
  settlementFromRow,
} from './mutation-status';
import type { SyncEngine } from './sync-engine-port';

export async function awaitMutationVerdict(
  engine: Pick<SyncEngine, 'db' | 'watch' | 'refreshQueries'>,
  mutationId: string
): Promise<MutationVerdict> {
  const { verdict, needsRepair } = await waitForSettlement(engine, mutationId);
  if (needsRepair) await engine.refreshQueries();
  return verdict;
}

async function waitForSettlement(
  engine: Pick<SyncEngine, 'db' | 'watch'>,
  mutationId: string
): Promise<MutationSettlement> {
  const initial = await readMutationSettlement(engine.db, mutationId);
  if (initial.verdict.status !== 'pending') return initial;
  const watch = engine.watch(mutationSettlementQuery(mutationId));
  const finished = Promise.withResolvers<MutationSettlement>();
  const check = () => {
    const row = watch.getSnapshot()[0];
    if (row === undefined) return;
    const settlement = settlementFromRow(row);
    if (settlement.verdict.status !== 'pending') finished.resolve(settlement);
  };
  const unsubscribe = watch.subscribe(check);
  try {
    check();
    return await finished.promise;
  } finally {
    unsubscribe();
  }
}
