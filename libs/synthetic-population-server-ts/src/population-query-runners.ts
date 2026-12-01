import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { queryRequires } from '@libs/permissions-shared-ts/query-permission';
import {
  syntheticPopulationDirectory,
  syntheticPopulationOverview,
  syntheticPopulationUser,
  syntheticPopulationUserEvents,
} from '@libs/synthetic-population-shared-ts/population-queries';
import {
  POPULATION_DIRECTORY_PAGE_SIZE,
  POPULATION_WORKERS_LIMIT,
  type SyntheticPopulationOverview,
} from '@libs/synthetic-population-shared-ts/population-views';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { implementQuery } from '@pkgs/sync-engine-server-ts/implement-query';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';
import {
  eventViewOf,
  userDetailOf,
  workerViewOf,
} from './population-view-mappers';
import {
  type PopulationReadDb,
  SyntheticPopulationReads,
} from './synthetic-population-reads';
import { readSyntheticPopulationDirectory } from './synthetic-population-user-directory';

export function readDbOf(ctx: QueryCtx): PopulationReadDb {
  return {
    query: <T extends Record<string, unknown>>(query: Sql<T>) =>
      ctx.db.query(query) as Promise<T[]>,
  };
}

function readsOf(ctx: QueryCtx): SyntheticPopulationReads {
  return new SyntheticPopulationReads(readDbOf(ctx), {
    clock: { now: () => ctx.env.now().getTime() },
  });
}

async function overviewOf(ctx: QueryCtx): Promise<SyntheticPopulationOverview> {
  const reads = readsOf(ctx);
  const config = await reads.config();
  const workers = (await reads.workers())
    .slice(0, POPULATION_WORKERS_LIMIT)
    .map(workerViewOf);
  const listed = new Set(workers.map((worker) => worker.id));
  const assignments = await reads.workerAssignments();
  const counts = await reads.counts();
  const events = await reads.events(null);
  return {
    config,
    online: counts.online,
    playing: counts.playing,
    matchmaking: counts.matchmaking,
    recovering: counts.recovering,
    workers,
    workerAssignments: assignments.filter((row) => listed.has(row.worker_id)),
    events: events.map(eventViewOf),
    observedAtMs: ctx.env.now().getTime(),
  };
}

const overviewRunner = implementQuery(syntheticPopulationOverview, {
  authorize: queryRequires(PERMISSION.syntheticPopulationView),
  run: (ctx) => overviewOf(ctx),
});

const directoryRunner = implementQuery(syntheticPopulationDirectory, {
  authorize: queryRequires(PERMISSION.syntheticPopulationView),
  run: (ctx, { q, cursor }) =>
    readSyntheticPopulationDirectory(readDbOf(ctx), {
      q,
      cursor,
      limit: POPULATION_DIRECTORY_PAGE_SIZE,
    }),
});

const userRunner = implementQuery(syntheticPopulationUser, {
  authorize: queryRequires(PERMISSION.syntheticPopulationInspect),
  async run(ctx, { id }) {
    const user = await readsOf(ctx).user(id);
    return { user: user === null ? null : userDetailOf(user) };
  },
});

const userEventsRunner = implementQuery(syntheticPopulationUserEvents, {
  authorize: queryRequires(PERMISSION.syntheticPopulationInspect),
  async run(ctx, { id }) {
    return { events: (await readsOf(ctx).events(id)).map(eventViewOf) };
  },
});

export const SYNTHETIC_POPULATION_RUNNERS = [
  overviewRunner,
  directoryRunner,
  userRunner,
  userEventsRunner,
] as const;
