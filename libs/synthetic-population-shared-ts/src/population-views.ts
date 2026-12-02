import { z } from 'zod';
import { checkpointSchema, syntheticPopulationConfigSchema } from './config';
import { inspectionSchema } from './inspection';
import { personaSchema } from './persona';

export const POPULATION_DIRECTORY_PAGE_SIZE = 50;
export const POPULATION_WORKERS_LIMIT = 200;
export const POPULATION_EVENTS_LIMIT = 100;
export const POPULATION_TEXT_LIMIT = 512;
export const POPULATION_EVENT_CONTEXT_LIMIT = 1_024;
export const POPULATION_RESULT_BYTES = 256 * 1024;
export const POPULATION_REPLAY_DECISIONS_SHOWN = 30;

const count = z.number().int().nonnegative();

export const syntheticUserViewSchema = z.object({
  id: z.string(),
  account_id: z.string().nullable(),
  username: z.string(),
  region: z.string(),
  paused: z.boolean(),
  worker_id: z.string().nullable(),
  generation: count,
  lease_until: z.string().nullable(),
  activity: z.string(),
  checkpoint: checkpointSchema.nullable(),
  application_version: z.string().nullable(),
  last_action: z.string().nullable(),
  last_error: z.string().nullable(),
  inspection_requested_at: z.string().nullable(),
  persona: personaSchema.nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type SyntheticUserView = z.infer<typeof syntheticUserViewSchema>;

export const syntheticUserDetailSchema = syntheticUserViewSchema.extend({
  inspection: inspectionSchema.nullable(),
});
export type SyntheticUserDetail = z.infer<typeof syntheticUserDetailSchema>;

export const syntheticPopulationEventViewSchema = z.object({
  id: z.string(),
  user_id: z.string().nullable(),
  worker_id: z.string().nullable(),
  generation: count,
  application_version: z.string().nullable(),
  correlation_id: z.string(),
  event: z.string(),
  context: z.unknown(),
  created_at: z.string(),
});
export type SyntheticPopulationEventView = z.infer<
  typeof syntheticPopulationEventViewSchema
>;

export const syntheticWorkerViewSchema = z.object({
  id: z.string(),
  application_version: z.string(),
  capacity: count,
  draining: z.boolean(),
  heartbeat_at: z.string(),
  memory_bytes: z.number().nonnegative().nullable(),
  cpu_milliseconds: z.number().nonnegative().nullable(),
  lease_failures: count,
});
export type SyntheticWorkerView = z.infer<typeof syntheticWorkerViewSchema>;

export const syntheticPopulationOverviewSchema = z.object({
  config: syntheticPopulationConfigSchema,
  online: count,
  playing: count,
  matchmaking: count,
  recovering: count,
  workers: z.array(syntheticWorkerViewSchema).max(POPULATION_WORKERS_LIMIT),
  workerAssignments: z
    .array(z.object({ worker_id: z.string(), count }))
    .max(POPULATION_WORKERS_LIMIT),
  events: z
    .array(syntheticPopulationEventViewSchema)
    .max(POPULATION_EVENTS_LIMIT),
  observedAtMs: z.number().nonnegative(),
});
export type SyntheticPopulationOverview = z.infer<
  typeof syntheticPopulationOverviewSchema
>;

export const syntheticPopulationDirectoryPageSchema = z.object({
  users: z.array(syntheticUserViewSchema).max(POPULATION_DIRECTORY_PAGE_SIZE),
  nextCursor: z.string().nullable(),
});
export type SyntheticPopulationDirectoryPage = z.infer<
  typeof syntheticPopulationDirectoryPageSchema
>;

export const syntheticUserEventsSchema = z.object({
  events: z
    .array(syntheticPopulationEventViewSchema)
    .max(POPULATION_EVENTS_LIMIT),
});
export type SyntheticUserEvents = z.infer<typeof syntheticUserEventsSchema>;

export const replayedDecisionSchema = z.object({
  eventId: z.string(),
  createdAt: z.string(),
  version: z.string().nullable(),
  result: z
    .object({
      selected: z.object({
        activity: z.string(),
        targetControlId: z.string().nullable(),
        game: z
          .object({ gameId: z.string(), timeControl: z.string() })
          .optional(),
      }),
      matches: z.boolean(),
    })
    .nullable(),
});
export type ReplayedDecision = z.infer<typeof replayedDecisionSchema>;

export const syntheticUserReplayResultSchema = z.object({
  userId: z.string(),
  scope: z.literal('recorded-decision-policy'),
  examined: count,
  reproduced: count,
  changed: count,
  unavailable: count,
  decisions: z
    .array(replayedDecisionSchema)
    .max(POPULATION_REPLAY_DECISIONS_SHOWN),
});
export type SyntheticUserReplayResult = z.infer<
  typeof syntheticUserReplayResultSchema
>;
