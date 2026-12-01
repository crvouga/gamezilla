import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { defineQuery } from '@pkgs/sync-engine-shared-ts/define-query';
import { z } from 'zod';
import {
  POPULATION_RESULT_BYTES,
  syntheticPopulationDirectoryPageSchema,
  syntheticPopulationOverviewSchema,
  syntheticUserDetailSchema,
  syntheticUserEventsSchema,
} from './population-views';
import { SYNTHETIC_POPULATION_TOPIC } from './synthetic-population-topic';

export const POPULATION_STALE_AFTER_MS = 15_000;

const entryChannel = (): Topic[] => [SYNTHETIC_POPULATION_TOPIC as Topic];

const userParams = z.object({ id: z.string().min(1).max(64) });

export const syntheticPopulationOverview = defineQuery({
  name: 'syntheticPopulation.overview',
  result: syntheticPopulationOverviewSchema,
  maxBytes: POPULATION_RESULT_BYTES,
  staleAfterMs: POPULATION_STALE_AFTER_MS,
  entryChannel,
});

export const syntheticPopulationDirectory = defineQuery({
  name: 'syntheticPopulation.directory',
  params: z.object({
    q: z.string().max(128),
    cursor: z.string().min(1).max(64).nullable(),
  }),
  sampleParams: { q: '', cursor: null },
  result: syntheticPopulationDirectoryPageSchema,
  maxBytes: POPULATION_RESULT_BYTES,
  staleAfterMs: POPULATION_STALE_AFTER_MS,
  entryChannel,
});

export const syntheticPopulationUser = defineQuery({
  name: 'syntheticPopulation.user',
  params: userParams,
  sampleParams: { id: 'sample' },
  result: z.object({ user: syntheticUserDetailSchema.nullable() }),
  maxBytes: POPULATION_RESULT_BYTES,
  staleAfterMs: POPULATION_STALE_AFTER_MS,
  entryChannel,
});

export const syntheticPopulationUserEvents = defineQuery({
  name: 'syntheticPopulation.userEvents',
  params: userParams,
  sampleParams: { id: 'sample' },
  result: syntheticUserEventsSchema,
  maxBytes: POPULATION_RESULT_BYTES,
  staleAfterMs: POPULATION_STALE_AFTER_MS,
  entryChannel,
});

export const SYNTHETIC_POPULATION_QUERIES = [
  syntheticPopulationOverview,
  syntheticPopulationDirectory,
  syntheticPopulationUser,
  syntheticPopulationUserEvents,
] as const;
