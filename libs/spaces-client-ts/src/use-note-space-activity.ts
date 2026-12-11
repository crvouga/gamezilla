import { isViewingSpaceClient } from '@libs/spaces-device-shared-ts/space-presence-client-id';
import {
  NoteActivity,
  SpaceActivityAttr,
} from '@libs/spaces-shared-ts/space-activity';
import { useClock, useTimers } from '@pkgs/clock-client-ts/solid';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { createEffect, createSignal } from 'solid-js';
import { useSpaceRoomClientId } from './space-room-context';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from './use-space-room-selector';

const NOTE_RETRY_MS = 1_000;

type PendingNote = {
  readonly epoch: number;
  readonly clientId: string;
  readonly at: number;
};

type NoteState = {
  sawOffline: boolean;
  sent: boolean;
  baseline: number | undefined;
  baselinedEpoch: number;
  pending: PendingNote | undefined;
};

function freshNoteState(): NoteState {
  return {
    sawOffline: false,
    sent: false,
    baseline: undefined,
    baselinedEpoch: -1,
    pending: undefined,
  };
}

function pendingNoteFor(
  state: NoteState,
  clientId: string,
  epoch: number,
  now: () => number
): PendingNote {
  const current = state.pending;
  if (current?.epoch === epoch && current.clientId === clientId) return current;
  const next = { epoch, clientId, at: now() };
  state.pending = next;
  return next;
}

function sendPending(
  state: NoteState,
  dispatch: (event: ReturnType<typeof NoteActivity>) => void,
  now: () => number,
  due: { readonly id: string; readonly epoch: number }
): void {
  if (state.sent) return;
  state.sent = true;
  const pending = pendingNoteFor(state, due.id, due.epoch, now);
  dispatch(NoteActivity({ clientId: due.id, at: pending.at }));
}

function alreadyNoted(
  state: NoteState,
  recorded: number | undefined,
  epoch: number
): boolean {
  if (epoch === 0) return recorded !== undefined;
  if (state.baselinedEpoch !== epoch) {
    state.baselinedEpoch = epoch;
    state.baseline = recorded;
    state.sent = false;
  }
  return recorded !== undefined && recorded !== state.baseline;
}

function onOnlineChange(
  state: NoteState,
  online: boolean,
  bumpEpoch: () => void
): void {
  if (!online) {
    state.sawOffline = true;
    return;
  }
  if (!state.sawOffline) return;
  state.sawOffline = false;
  state.sent = false;
  bumpEpoch();
}

type NoteDue = {
  readonly id: string;
  readonly recorded: number | undefined;
  readonly epoch: number;
};

export function useNoteSpaceActivity(): () => void {
  const dispatch = useSpaceRoomDispatch();
  const clientId = useSpaceRoomClientId();
  const activity = useSpaceRoomSelector(SpaceActivityAttr.activity.from);
  const connected = useSpaceRoomSelector(RoomMetaAttr.isConnected.from);
  const engine = useSyncEngine();
  const timers = useTimers();
  const clock = useClock();
  const [attempt, setAttempt] = createSignal(0);
  const [epoch, setEpoch] = createSignal(0);
  const state = freshNoteState();

  const note = (): void => {
    const id = clientId();
    if (id === null || !isViewingSpaceClient(id)) return;
    dispatch(NoteActivity({ clientId: id, at: clock.now() }));
  };

  createEffect(
    () => engine.status().online,
    (online) =>
      onOnlineChange(state, online, () => setEpoch((value) => value + 1))
  );

  createEffect(
    (): NoteDue | null => {
      attempt();
      const id = clientId();
      const online = engine.status().online && connected();
      if (id === null || !isViewingSpaceClient(id) || !online) return null;
      return { id, recorded: activity()[id], epoch: epoch() };
    },
    (due) => {
      if (due === null || alreadyNoted(state, due.recorded, due.epoch)) return;
      sendPending(state, dispatch, () => clock.now(), due);
      const handle = timers.setTimeout(() => {
        state.sent = false;
        setAttempt((value) => value + 1);
      }, NOTE_RETRY_MS);
      return () => timers.clearTimeout(handle);
    }
  );

  return note;
}
