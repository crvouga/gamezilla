import type { Message } from '@pkgs/message-shared-ts/message';
import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import { z } from 'zod';
import {
  type SimulationCheckpoint,
  simulationCheckpointSchema,
} from './simulation-session-state';
import type { SimulationSessionView } from './simulation-session-view';

const schema = z
  .object({
    source: z.string().min(1).max(131_072),
    checkpoint: simulationCheckpointSchema,
  })
  .strict();
export type SimulationRecovery = z.infer<typeof schema>;
export const RecoverSimulation = createMessageNamespace(
  'game-simulation-recovery'
)<z.infer<typeof schema>>(
  'checkpoint',
  (value): value is z.infer<typeof schema> => schema.safeParse(value).success
);

const recoverySources = new WeakMap<SimulationSessionView, string>();

export function simulationRecoverySource(view: SimulationSessionView): string {
  const cached = recoverySources.get(view);
  if (cached !== undefined) return cached;
  const source = JSON.stringify({
    id: view.id,
    position: view.position,
    execution: view.execution,
    controllers: [...view.controllers].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0
    ),
  });
  recoverySources.set(view, source);
  return source;
}

function checkpointFollows(
  view: SimulationSessionView,
  execution: SimulationExecution,
  checkpoint: SimulationCheckpoint
): boolean {
  const saved = checkpoint.execution;
  return (
    checkpoint.gameId === view.id &&
    checkpoint.previousEpoch === execution.epoch &&
    saved.epoch === execution.epoch &&
    saved.generation === execution.generation &&
    saved.inputGeneration === execution.inputGeneration &&
    !(saved.tick < execution.tick)
  );
}

export function recoverSimulation(
  view: SimulationSessionView | null,
  payload: Message
) {
  if (view === null || !view.active || !RecoverSimulation.is(payload))
    return null;
  const saved = payload.payload;
  const execution = view.execution;
  if (
    execution === undefined ||
    saved.source !== simulationRecoverySource(view) ||
    !checkpointFollows(view, execution, saved.checkpoint) ||
    view.simulation.codec.decode(saved.checkpoint.position) === null
  )
    return null;
  return saved.checkpoint;
}
