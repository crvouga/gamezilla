import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type { LogEntry, RoomEvent, RoomModule } from './types';

export const RoomEventWithheld = createMessageNamespace('room-private')(
  'withheld',
  (value): value is Record<string, never> =>
    isPlainRecord(value) && Object.keys(value).length === 0
);

export type RoomEventWithheldMessage = ReturnType<typeof RoomEventWithheld>;

const WITHHELD: RoomEventWithheldMessage = RoomEventWithheld({});

export type RoomAudience<E extends RoomEvent> = {
  readonly audience?: RoomModule<never, never, E>['audience'];
};

export function readableBy<E extends RoomEvent>(
  module: RoomAudience<E>,
  event: E,
  viewer: string
): boolean {
  const audience = module.audience?.(event) ?? null;
  return audience === null || audience.includes(viewer);
}

export function hasPrivateEntries<E extends RoomEvent>(
  module: RoomAudience<E>,
  entries: readonly LogEntry<E>[]
): boolean {
  if (module.audience === undefined) return false;
  return entries.some((entry) => module.audience?.(entry.event) != null);
}

export function entriesFor<E extends RoomEvent>(
  module: RoomAudience<E>,
  entries: readonly LogEntry<E>[],
  viewer: string
): readonly LogEntry<E | RoomEventWithheldMessage>[] {
  if (!hasPrivateEntries(module, entries)) return entries;
  return entries.map(
    (entry): LogEntry<E | RoomEventWithheldMessage> =>
      readableBy(module, entry.event, viewer)
        ? entry
        : { ...entry, event: WITHHELD }
  );
}
