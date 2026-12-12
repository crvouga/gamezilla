import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import { RoomCacheInvalidated } from '@pkgs/room-root-shared-ts/cache-invalidation';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type { RoomDispatch } from './room-server-dispatch';

const crash: Assert = Assert.crash();

export async function loadRoomSnapshot<S extends RoomState, Identity>(
  module: Pick<
    RoomDispatch<S, Identity>['commands'],
    'initialState' | 'applyEvent'
  >,
  storage: RoomStorage,
  topic: string
) {
  const entries = await storage.loadEventsAfter(topic, 0);
  let state = module.initialState();
  for (const entry of entries) {
    crash.ok(
      isMessageEnvelope(entry.event),
      'Tiger: stored room events must be Message envelopes with wire-valid type',
      { event: entry.event }
    );
    if (!RoomCacheInvalidated.is(entry.event))
      state = module.applyEvent(state, entry.event);
  }
  const lastSeq =
    entries.length > 0
      ? present(entries[entries.length - 1], 'entries[entries.length - 1]').seq
      : await storage.getLastSeq(topic);
  return { state, lastSeq };
}
