import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { isMessageEnvelope } from '@pkgs/message-shared-ts/message';
import { RoomCacheInvalidated } from '@pkgs/room-root-shared-ts/cache-invalidation';
import type {
  LogEntry,
  RoomActor,
  RoomEvent,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

const crash: Assert = Assert.crash();

export function committedRoomEntries<E extends RoomEvent>(args: {
  readonly events: readonly E[];
  readonly base: number;
  readonly actor: RoomActor;
  readonly ts: number;
}): LogEntry<E>[] {
  crash.ok(args.events.length > 0, 'handle must produce events on success');
  return args.events.map((event, index) => {
    crash.ok(
      isMessageEnvelope(event),
      'Tiger: room events must be Message envelopes with wire-valid type',
      { event }
    );
    return {
      seq: args.base + index + 1,
      event,
      actor: args.actor,
      ts: args.ts,
    };
  });
}

export function reduceCommittedEntries<S extends RoomState>(
  module: { applyEvent(state: S, event: RoomEvent): S },
  state: S,
  entries: readonly LogEntry[]
): S {
  let next = state;
  for (const entry of entries)
    if (!RoomCacheInvalidated.is(entry.event))
      next = module.applyEvent(next, entry.event);
  return next;
}
