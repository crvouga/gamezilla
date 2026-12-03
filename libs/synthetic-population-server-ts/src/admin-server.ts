import { decideGrantsOnServer } from '@libs/permissions-server-ts/decide-on-server';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import { SYNTHETIC_POPULATION_TOPIC } from '@libs/synthetic-population-shared-ts/synthetic-population-topic';
import { syntheticPopulationExecutors } from './population-executors';
import { SYNTHETIC_POPULATION_RUNNERS } from './population-query-runners';

const OBSERVATION_PERMISSIONS = [
  PERMISSION.syntheticPopulationView,
  PERMISSION.syntheticPopulationInspect,
];

export const SYNTHETIC_POPULATION_ADMIN_SERVER = defineSubServer({
  name: 'population-administration',
  pubsubTopics: async (ctx) =>
    (
      await decideGrantsOnServer(ctx.db, {
        actor: ctx,
        keys: OBSERVATION_PERMISSIONS,
        nowMs: ctx.nowMs,
      })
    ).length > 0
      ? [SYNTHETIC_POPULATION_TOPIC]
      : [],
  queryRunners: SYNTHETIC_POPULATION_RUNNERS,
  mutationExecutors: syntheticPopulationExecutors(),
});
