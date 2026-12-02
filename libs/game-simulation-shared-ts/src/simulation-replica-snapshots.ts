import type { Message } from '@pkgs/message-shared-ts/message';
import {
  type SimulationSnapshotPayload,
  SimulationStateChanged,
} from './simulation-messages';

/** Admits a state message for the expected epoch that is newer than the latest snapshot. */
export function acceptedSnapshot(
  message: Message,
  expectedEpoch: string,
  latest: SimulationSnapshotPayload | null
): SimulationSnapshotPayload | null {
  if (
    !SimulationStateChanged.is(message) ||
    message.payload.epoch !== expectedEpoch
  )
    return null;
  const snapshot = message.payload;
  if (
    latest?.epoch === snapshot.epoch &&
    (snapshot.revision <= latest.revision || snapshot.tick < latest.tick)
  )
    return null;
  return snapshot;
}

export function startsNewPlayback(
  previous: SimulationSnapshotPayload | null,
  snapshot: SimulationSnapshotPayload
): boolean {
  return (
    previous?.epoch !== snapshot.epoch || previous.paused !== snapshot.paused
  );
}
