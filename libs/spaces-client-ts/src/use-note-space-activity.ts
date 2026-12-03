import {
  NoteActivity,
  SpaceActivityAttr,
} from '@libs/spaces-shared-ts/space-activity';
import { isViewingSpaceClient } from '@libs/spaces-shared-ts/space-presence-client-id';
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
  const sawOffline = { current: false };
  const baseline = { current: undefined as number | undefined };
  const baselinedEpoch = { current: -1 };
  const sent = { current: false };
  const pending = {
    current: undefined as
      | { epoch: number; clientId: string; at: number }
      | undefined,
  };

  const sendPending = (id: string, current: number): void => {
    if (sent.current) return;
    sent.current = true;
    if (pending.current?.epoch !== current || pending.current.clientId !== id)
      pending.current = { epoch: current, clientId: id, at: clock.now() };
    dispatch(NoteActivity({ clientId: id, at: pending.current.at }));
  };

  const note = (): void => {
    const id = clientId();
    if (id === null || !isViewingSpaceClient(id)) return;
    dispatch(NoteActivity({ clientId: id, at: clock.now() }));
  };

  createEffect(
    () => engine.status().online,
    (online) => {
      if (!online) {
        sawOffline.current = true;
        return;
      }
      if (!sawOffline.current) return;
      sawOffline.current = false;
      sent.current = false;
      setEpoch((value) => value + 1);
    }
  );

  const alreadyNoted = (recorded: number | undefined, current: number) => {
    if (current === 0) return recorded !== undefined;
    if (baselinedEpoch.current !== current) {
      baselinedEpoch.current = current;
      baseline.current = recorded;
      sent.current = false;
    }
    return recorded !== undefined && recorded !== baseline.current;
  };

  createEffect(
    () => {
      attempt();
      const id = clientId();
      const online = engine.status().online && connected();
      if (id === null || !isViewingSpaceClient(id) || !online) return null;
      return { id, recorded: activity()[id], epoch: epoch() };
    },
    (due) => {
      if (due === null || alreadyNoted(due.recorded, due.epoch)) return;
      sendPending(due.id, due.epoch);
      const handle = timers.setTimeout(() => {
        sent.current = false;
        setAttempt((value) => value + 1);
      }, NOTE_RETRY_MS);
      return () => timers.clearTimeout(handle);
    }
  );

  return note;
}
