import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import type { CommitArgs } from '@pkgs/room-root-shared-ts/room-server-types';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import { ROOM_SERVICE_IDENTITY } from '@pkgs/room-root-shared-ts/service-identity';
import type { RoomEvent, RoomState } from '@pkgs/room-root-shared-ts/types';
import type { RoomDispatch } from './room-server-dispatch';

const crash: Assert = Assert.crash();

export async function planAvailabilityCommit<
  S extends RoomState,
  Identity,
>(args: {
  readonly module: Pick<
    RoomDispatch<S, Identity>['connections'],
    'availabilityChange'
  >;
  readonly storage: RoomStorage;
  readonly topic: string;
  readonly state: S;
  readonly available: boolean;
  readonly now: number;
  readonly lastSeq: number;
}): Promise<CommitArgs<RoomEvent> | null> {
  const change = args.module.availabilityChange?.(
    args.state,
    args.available,
    args.now
  );
  if (change === null || change === undefined) return null;
  const commandId = `availability:${String(args.now)}:${String(args.lastSeq + 1)}`;
  crash.ok(
    (await args.storage.getDedupOutcome(args.topic, commandId)) === null,
    'availability command id was already decided',
    { commandId }
  );
  return {
    actor: { id: ROOM_SERVICE_IDENTITY, clientId: 'host' },
    commandId,
    events: change.events,
    effects: change.effects ?? [],
  };
}
