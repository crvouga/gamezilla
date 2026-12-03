import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import {
  SYNTHETIC_BULK_COMMANDS,
  SYNTHETIC_CONTROL_COMMANDS,
  syntheticPopulationConfigSchema,
} from './config';
import { syntheticUserReplayResultSchema } from './population-views';

export const POPULATION_OPERATION_EXPIRY_MS = 10 * 60_000;
export const POPULATION_CONFIG_SERIAL_KEY = 'population-config';
export const POPULATION_BULK_SERIAL_KEY = 'population-bulk';
export const POPULATION_BULK_BATCH_SIZE = 500;

export const POPULATION_OPERATION_REJECTIONS = {
  commandReused: 'command_identifier_reused',
  configurationChanged: 'configuration_changed',
  userNotFound: 'synthetic_user_not_found',
} as const;

const userId = z.string().min(1).max(64);
const count = z.number().int().nonnegative();
const userSerialKey = (userId: string): string => `population-user:${userId}`;

export const configureSyntheticPopulation = defineMutation({
  name: 'configureSyntheticPopulation',
  execution: 'server',
  args: syntheticPopulationConfigSchema,
  result: z.object({ config: syntheticPopulationConfigSchema }),
  requiresOnline: true,
  expiresAfterMs: POPULATION_OPERATION_EXPIRY_MS,
  serializeBy: () => POPULATION_CONFIG_SERIAL_KEY,
});

export const commandSyntheticUser = defineMutation({
  name: 'commandSyntheticUser',
  execution: 'server',
  args: z.object({ userId, command: z.enum(SYNTHETIC_CONTROL_COMMANDS) }),
  result: z.object({
    userId,
    command: z.enum(SYNTHETIC_CONTROL_COMMANDS),
  }),
  requiresOnline: true,
  expiresAfterMs: POPULATION_OPERATION_EXPIRY_MS,
  serializeBy: (args) => userSerialKey(args.userId),
});

export const inspectSyntheticUser = defineMutation({
  name: 'inspectSyntheticUser',
  execution: 'server',
  args: z.object({ userId }),
  result: z.object({ userId }),
  requiresOnline: true,
  expiresAfterMs: POPULATION_OPERATION_EXPIRY_MS,
  serializeBy: (args) => userSerialKey(args.userId),
});

export const commandAllSyntheticUsers = defineMutation({
  name: 'commandAllSyntheticUsers',
  execution: 'server',
  args: z.object({ command: z.enum(SYNTHETIC_BULK_COMMANDS) }),
  result: z.object({
    command: z.enum(SYNTHETIC_BULK_COMMANDS),
    usersReached: count,
    batches: count,
  }),
  requiresOnline: true,
  expiresAfterMs: POPULATION_OPERATION_EXPIRY_MS,
  serializeBy: () => POPULATION_BULK_SERIAL_KEY,
});

export const replaySyntheticUser = defineMutation({
  name: 'replaySyntheticUser',
  execution: 'server',
  args: z.object({ userId }),
  result: syntheticUserReplayResultSchema,
  requiresOnline: true,
  expiresAfterMs: POPULATION_OPERATION_EXPIRY_MS,
});

export const SYNTHETIC_POPULATION_OPERATIONS = [
  configureSyntheticPopulation,
  commandSyntheticUser,
  inspectSyntheticUser,
  commandAllSyntheticUsers,
  replaySyntheticUser,
] as const;
