import type { ExecuteCtx } from '@pkgs/sync-engine-results-shared-ts/mutation-executor';
import type { SyntheticPopulationPorts } from './records';
import { notifyPopulationChanged } from './request-ports';
import { SyntheticPopulationAdministration } from './synthetic-population-administration';
import { SyntheticPopulationBulkCommands } from './synthetic-population-bulk-command';
import { SyntheticPopulationReads } from './synthetic-population-reads';

export type PopulationRun = {
  readonly ctx: ExecuteCtx;
  readonly actorId: string;
  readonly ports: SyntheticPopulationPorts;
  readonly reads: SyntheticPopulationReads;
  readonly admin: SyntheticPopulationAdministration;
  readonly bulk: SyntheticPopulationBulkCommands;
};

function sequentialIds(operationId: string): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `${operationId}:${String(next)}`;
  };
}

export function populationRun(ctx: ExecuteCtx): PopulationRun {
  const now = (): number => ctx.env.now().getTime();
  const ports: SyntheticPopulationPorts = {
    clock: { now },
    createId: sequentialIds(ctx.operation.id),
    notify: () => notifyPopulationChanged({ sql: ctx.sql, now }),
  };
  return {
    ctx,
    ports,
    actorId: ctx.env.accountId ?? ctx.env.actorId,
    reads: new SyntheticPopulationReads(ctx.sql, ports),
    admin: new SyntheticPopulationAdministration(ctx.sql, ports),
    bulk: new SyntheticPopulationBulkCommands(ctx.sql, ports),
  };
}
