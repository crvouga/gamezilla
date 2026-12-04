import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import type { SimulationCheckpoint } from './simulation-session-state';

export function staleSimulationCheckpoint(
  before: SimulationExecution | undefined,
  checkpoint: SimulationCheckpoint
): boolean {
  const after = checkpoint.execution;
  return (
    before !== undefined &&
    before.epoch === after.epoch &&
    (after.tick < before.tick ||
      after.inputGeneration < before.inputGeneration ||
      Object.entries(before.acknowledged).some(
        ([player, sequence]) => (after.acknowledged[player] ?? 0) < sequence
      ))
  );
}

function startsNewEpoch(
  before: SimulationExecution | undefined,
  checkpoint: SimulationCheckpoint
): boolean {
  const after = checkpoint.execution;
  return (
    checkpoint.previousEpoch === (before?.epoch ?? null) &&
    after.generation === (before?.generation ?? 0) + 1 &&
    after.tick === (before?.tick ?? 0)
  );
}

export function validSimulationCheckpoint(
  before: SimulationExecution | undefined,
  checkpoint: SimulationCheckpoint
): boolean {
  const after = checkpoint.execution;
  if (checkpoint.previousEpoch !== after.epoch)
    return startsNewEpoch(before, checkpoint);
  if (
    before === undefined ||
    before.epoch !== after.epoch ||
    after.tick < before.tick ||
    after.inputGeneration < before.inputGeneration
  )
    return false;
  return Object.entries(before.acknowledged).every(
    ([player, sequence]) => (after.acknowledged[player] ?? 0) >= sequence
  );
}
