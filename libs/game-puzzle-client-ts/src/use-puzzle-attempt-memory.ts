import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PuzzlePlayAttr } from '@libs/game-puzzle-shared-ts/play-attr';
import { PuzzleResultAttr } from '@libs/game-puzzle-shared-ts/play-result';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { useSecureStorageStore } from '@pkgs/secure-storage-root-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  type Setter,
} from 'solid-js';
import { useIsPuzzleDriver } from './use-puzzle-space-role';

function keyPart(value: string): string {
  return Array.from(value, (character) =>
    present(character.codePointAt(0), 'character.codePointAt(0)').toString(16)
  ).join('-');
}

type Snapshot = {
  readonly key: string | null;
  readonly value: string | null;
  readonly ready: boolean;
  readonly unavailable: boolean;
};

type Pending = { readonly key: string; readonly id: string };

function watchStoredAttempt(
  store: ReturnType<typeof useSecureStorageStore>,
  log: ReturnType<typeof useLogger>,
  key: Accessor<string | null>,
  setSnapshot: Setter<Snapshot>
): void {
  createEffect(key, (current) => {
    if (current === null) return;
    let active = true;
    const refresh = () => {
      if (!active) return;
      setSnapshot({
        key: current,
        value: store.getValue(current),
        ready: store.isHydrated(current),
        unavailable: false,
      });
    };
    const unsubscribe = store.subscribe(current, refresh);
    refresh();
    void store.hydrate(current).catch((error: unknown) => {
      if (!active) return;
      log.error('Puzzle resume memory could not be read', { error });
      setSnapshot({
        key: current,
        value: null,
        ready: true,
        unavailable: true,
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  });
}

function saveUnsaved(
  store: ReturnType<typeof useSecureStorageStore>,
  log: ReturnType<typeof useLogger>,
  unsaved: () => Pending | null
): void {
  createEffect(unsaved, (pending) => {
    if (pending === null) return;
    void store.write(pending.key, pending.id).catch((error: unknown) => {
      log.error('Puzzle resume memory could not be saved', { error });
    });
  });
}

export function usePuzzleAttemptMemory() {
  const myId = useMyId();
  const spaceId = useSpaceRoomSessionId();
  const attempt = useSpaceRoomSelector(PuzzleResultAttr.attempt.from);
  const status = useSpaceRoomSelector(PuzzlePlayAttr.status.from);
  const canPick = useIsPuzzleDriver();
  const store = useSecureStorageStore();
  const log = useLogger('puzzle-attempt-memory');
  const key = createMemo(() =>
    myId().length === 0 || spaceId() === null
      ? null
      : `chess.puzzle.attempt.${keyPart(myId())}.${keyPart(present(spaceId(), 'spaceId()'))}`
  );
  const [snapshot, setSnapshot] = createSignal<Snapshot>({
    key: null,
    value: null,
    ready: false,
    unavailable: false,
  });
  watchStoredAttempt(store, log, key, setSnapshot);
  const ready = createMemo(() => snapshot().key === key() && snapshot().ready);
  const seen = createMemo(
    () => ready() && (snapshot().unavailable || snapshot().value === attempt())
  );
  saveUnsaved(store, log, () => {
    const current = key();
    const id = attempt();
    const playing = status() === 'solving' || status() === 'wrong';
    if (!ready() || !canPick() || !playing || current === null || id === null)
      return null;
    return snapshot().value === id ? null : { key: current, id };
  });
  return { ready, seen };
}
