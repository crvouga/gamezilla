import type { SimulationSnapshotPayload } from '@libs/game-simulation-shared-ts/simulation-messages';
import {
  createMessageNamespace,
  isMessageEnvelope,
  isPlainRecord,
  type Message,
} from '@pkgs/message-shared-ts/message';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  RecoverSimulation,
  simulationRecoverySource,
} from './simulation-recovery';
import { selectRoomSimulation } from './simulation-room-selection';

type OwnedRecovery = {
  readonly token: string;
  readonly recovery: ReturnType<typeof RecoverSimulation>;
};
export const LocalSimulationRecovery = createMessageNamespace(
  'game-local-recovery'
)<OwnedRecovery>(
  'checkpoint',
  (value): value is OwnedRecovery =>
    isPlainRecord(value) &&
    typeof value['token'] === 'string' &&
    value['token'].length > 0 &&
    isMessageEnvelope(value['recovery']) &&
    RecoverSimulation.is(value['recovery'])
);

export function savedLocalSimulationRecovery(
  payload: Message,
  token: string | undefined
): Message | null {
  if (token === undefined) return payload;
  return LocalSimulationRecovery.is(payload) && payload.payload.token === token
    ? payload.payload.recovery
    : null;
}

export function streamedLocalSimulationRecovery(
  state: RoomState,
  rules: TurnGames,
  owner: string,
  snapshot: SimulationSnapshotPayload | undefined
): Message | null {
  const view = selectRoomSimulation(state, rules, owner);
  const execution = view?.execution;
  if (
    snapshot === undefined ||
    view == null ||
    execution === undefined ||
    snapshot.epoch !== `${execution.epoch}:${execution.inputGeneration}` ||
    snapshot.tick < execution.tick
  )
    return null;
  return RecoverSimulation({
    source: simulationRecoverySource(view),
    checkpoint: {
      gameId: view.id,
      position: snapshot.state,
      previousEpoch: execution.epoch,
      execution: {
        ...execution,
        tick: snapshot.tick,
        acknowledged: snapshot.acknowledged,
      },
    },
  });
}
