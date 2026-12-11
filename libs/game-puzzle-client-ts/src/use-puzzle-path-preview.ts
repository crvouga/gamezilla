import { useMyId } from '@libs/auth-client-ts/use-current-user';
import type { PuzzlePlayerProps } from '@libs/puzzle-draft-client-ts/puzzle-content-client';
import {
  type SpaceOpenRoomEntry,
  useSpaceOpenRoomEntry,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import {
  useSpaceRoomClientId,
  useSpaceRoomSessionId,
} from '@libs/spaces-client-ts/space-room-context';
import { useSpaceRoomSelector } from '@libs/spaces-client-ts/use-space-room-selector';
import { PreviewPuzzlePath } from '@libs/spaces-shared-ts/puzzle-path-preview';
import { SpaceDeviceControlAttr } from '@libs/spaces-shared-ts/space-device-control';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { RoomMetaAttr } from '@pkgs/room-root-client-ts/room-meta';
import { createEffect, createMemo, createSignal, onCleanup } from 'solid-js';

const UPDATE_INTERVAL_MS = 50;
const KEEP_ALIVE_MS = 1000;
const PREVIEW_LEASE_MS = 3000;

type Preview = ReturnType<typeof PreviewPuzzlePath>['payload'];
type Scope = Pick<Preview, 'attemptId' | 'positionId'>;
type Room = SpaceOpenRoomEntry['room'];

function samePosition(a: Scope, b: Scope): boolean {
  return a.attemptId === b.attemptId && a.positionId === b.positionId;
}

function createPreviewSender(
  source: () => Room | undefined,
  scope: () => Scope
): NonNullable<PuzzlePlayerProps['pathPreview']>['show'] {
  const timers = useTimers();
  let staged: { scope: Scope; read: () => string } | undefined;
  let sent: { room: Room; preview: Preview } | undefined;
  let scheduled: ReturnType<typeof timers.setTimeout> | undefined;
  let heartbeat: ReturnType<typeof timers.setInterval> | undefined;

  function clear() {
    if (scheduled !== undefined) timers.clearTimeout(scheduled);
    if (heartbeat !== undefined) timers.clearInterval(heartbeat);
    scheduled = undefined;
    heartbeat = undefined;
    staged = undefined;
    if (sent !== undefined && sent.room === source())
      sent.room.sendSignal(
        PreviewPuzzlePath({ ...sent.preview, action: null })
      );
    sent = undefined;
  }
  onCleanup(clear);

  function keepAlive() {
    if (
      sent !== undefined &&
      sent.room === source() &&
      samePosition(sent.preview, scope())
    )
      sent.room.sendSignal(PreviewPuzzlePath(sent.preview));
  }

  function publish(room: Room) {
    scheduled = undefined;
    const next = staged;
    staged = undefined;
    if (
      next === undefined ||
      room !== source() ||
      !samePosition(next.scope, scope())
    )
      return;
    const preview = { ...next.scope, action: next.read() };
    room.sendSignal(PreviewPuzzlePath(preview));
    sent = { room, preview };
    heartbeat ??= timers.setInterval(keepAlive, KEEP_ALIVE_MS);
  }

  return (read) => {
    const room = source();
    if (read === null || room === undefined) {
      clear();
      return;
    }
    staged = { scope: scope(), read };
    scheduled ??= timers.setTimeout(() => publish(room), UPDATE_INTERVAL_MS);
  };
}

function createPreviewReceiver(
  room: () => Room | undefined,
  scope: () => Scope
) {
  const timers = useTimers();
  const [remote, setRemote] = createSignal<Preview | null>(null);
  createEffect(room, (current) => {
    setRemote(null);
    if (current === undefined) return;
    let expiry: ReturnType<typeof timers.setTimeout> | undefined;
    const stop = current.subscribeSignal((signal) => {
      if (!PreviewPuzzlePath.is(signal)) return;
      const preview = signal.payload;
      if (preview.attemptId !== scope().attemptId) return;
      if (expiry !== undefined) timers.clearTimeout(expiry);
      setRemote(preview.action === null ? null : preview);
      if (preview.action !== null)
        expiry = timers.setTimeout(() => setRemote(null), PREVIEW_LEASE_MS);
    });
    return () => {
      stop();
      if (expiry !== undefined) timers.clearTimeout(expiry);
    };
  });
  return createMemo(() => {
    const value = remote();
    return room() !== undefined &&
      value !== null &&
      samePosition(value, scope())
      ? value.action
      : null;
  });
}

export function usePuzzlePathPreview(
  scope: () => Scope
): NonNullable<PuzzlePlayerProps['pathPreview']> {
  const me = useMyId();
  const clientId = useSpaceRoomClientId();
  const spaceId = useSpaceRoomSessionId();
  const entry = useSpaceOpenRoomEntry(() => spaceId() ?? '');
  const controls = useSpaceRoomSelector(SpaceDeviceControlAttr.controls.from);
  const synced = useSpaceRoomSelector(RoomMetaAttr.isSynced.from);
  const connected = useSpaceRoomSelector(RoomMetaAttr.isConnected.from);
  const following = createMemo(() => {
    const controller = controls()[me()];
    return controller !== undefined && controller.clientId !== clientId();
  });
  const room = () => (connected() && synced() ? entry()?.room : undefined);
  const show = createPreviewSender(
    () => (following() ? undefined : room()),
    scope
  );
  const action = createPreviewReceiver(
    () => (following() ? room() : undefined),
    scope
  );
  return {
    get action() {
      return action();
    },
    show,
  };
}
