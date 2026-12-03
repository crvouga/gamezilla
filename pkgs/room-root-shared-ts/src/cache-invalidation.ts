import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import type { LogEntry } from './types';

export const RoomCacheInvalidated = createMessageNamespace('room-cache')(
  'invalidated',
  (value): value is Record<string, never> =>
    isPlainRecord(value) && Object.keys(value).length === 0
);

export function cacheWasInvalidated(entries: readonly LogEntry[]): boolean {
  return entries.some((entry) => RoomCacheInvalidated.is(entry.event));
}
