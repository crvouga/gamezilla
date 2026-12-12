import { SimulationStateChanged } from '@libs/game-simulation-shared-ts/simulation-messages';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { SimulationExecution } from '@pkgs/turn-game-shared-ts/simulation-execution';
import {
  RecoverSimulation,
  type SimulationRecovery,
  simulationRecoverySource,
} from './simulation-recovery';
import type {
  SimulationSessionBinding,
  SimulationSessionView,
} from './simulation-session-view';

export function publishRecoverableSimulation(args: {
  readonly message: Message;
  readonly view: SimulationSessionView;
  readonly execution: SimulationExecution;
  readonly phase: SimulationExecution['phase'];
  readonly persist: SimulationSessionBinding['persist'];
  readonly publish: (
    recovery: SimulationRecovery,
    checkpoint: Message<SimulationRecovery>
  ) => void;
  readonly onError: (error: unknown) => void;
}): Promise<void> {
  if (!SimulationStateChanged.is(args.message)) return Promise.resolve();
  const snapshot = args.message.payload;
  const execution = {
    ...args.execution,
    phase: args.phase,
    started: args.execution.started || args.phase === 'running',
    tick: snapshot.tick,
    acknowledged: snapshot.acknowledged,
  };
  const checkpoint = RecoverSimulation({
    source: simulationRecoverySource(args.view),
    checkpoint: {
      gameId: args.view.id,
      position: snapshot.state,
      execution,
      previousEpoch: execution.epoch,
    },
  });
  return args.persist(checkpoint, snapshot.revision).then((saved) => {
    if (saved) args.publish(checkpoint.payload, checkpoint);
  }, args.onError);
}
