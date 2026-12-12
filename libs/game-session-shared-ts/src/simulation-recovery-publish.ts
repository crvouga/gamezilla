import type { Message } from '@pkgs/message-shared-ts/message';
import type { SimulationFrame } from './simulation-frame-persistence';
import {
  RecoverSimulation,
  type SimulationRecovery,
  simulationRecoverySource,
} from './simulation-recovery';
import type { SimulationSessionBinding } from './simulation-session-view';

export function publishRecoverableSimulation(args: {
  readonly frame: SimulationFrame;
  readonly persist: SimulationSessionBinding['persist'];
  readonly publish: (
    recovery: SimulationRecovery,
    checkpoint: Message<SimulationRecovery>
  ) => void;
  readonly onError: (error: unknown) => void;
}): Promise<void> {
  const { frame } = args;
  const snapshot = frame.message.payload;
  const execution = {
    ...frame.execution,
    phase: frame.phase,
    started: frame.execution.started || frame.phase === 'running',
    tick: snapshot.tick,
    acknowledged: snapshot.acknowledged,
  };
  const checkpoint = RecoverSimulation({
    source: simulationRecoverySource(frame.view),
    checkpoint: {
      gameId: frame.view.id,
      position: snapshot.state,
      execution,
      previousEpoch: execution.epoch,
    },
  });
  return args.persist(checkpoint, snapshot.revision).then((saved) => {
    if (saved) args.publish(checkpoint.payload, checkpoint);
  }, args.onError);
}
