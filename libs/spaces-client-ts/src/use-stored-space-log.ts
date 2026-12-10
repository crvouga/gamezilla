import { useKvOptional } from '@pkgs/kv-root-client-ts/solid';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { keyValueRoomClientKeywords } from '@pkgs/room-root-client-ts/keys';
import { KeyValueClientRoomStorage } from '@pkgs/room-root-client-ts/storage';
import type { LogEntry } from '@pkgs/room-root-shared-ts/types';
import { type Accessor, createSignal, onCleanup } from 'solid-js';

const NO_ENTRIES: readonly LogEntry[] = [];

export function loadStoredSpaceLog(
  kv: Kv,
  spaceId: string
): Promise<readonly LogEntry[]> {
  const { committed, queue } = keyValueRoomClientKeywords(spaceId);
  return new KeyValueClientRoomStorage(kv, committed, queue)
    .loadCommitted()
    .then(
      ({ entries }) => entries,
      () => NO_ENTRIES
    );
}

export function useStoredSpaceLog(
  spaceId: string
): Accessor<readonly LogEntry[]> {
  const kv = useKvOptional();
  const [log, setLog] = createSignal<readonly LogEntry[]>(NO_ENTRIES);
  if (kv === undefined || spaceId.length === 0) return log;
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  void loadStoredSpaceLog(kv, spaceId).then((entries) => {
    if (alive) setLog(entries);
  });
  return log;
}
