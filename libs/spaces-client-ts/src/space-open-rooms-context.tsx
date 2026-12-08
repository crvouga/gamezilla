import { useMyDeviceId, useMyId } from '@libs/auth-client-ts/use-current-user';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useMutationFeedback } from '@pkgs/sync-engine-client-ts/use-mutation-feedback';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, For, Show } from 'solid-js';
import { useEnsureGamesLoaded } from './games-provider';
import { useSpaceModuleReady } from './space-module-context';
import {
  SpaceOpenRoomsStoreProvider,
  useSpaceOpenRooms,
  useSpaceOpenRoomsPendingClear,
} from './space-open-rooms-store';
import { useOpenSpaceSessionIds } from './use-open-space-session-ids';
import { SpaceField, useSpaceColumn } from './use-space-column';
import { useSpaceJoinSnapshot } from './use-space-join-snapshot';

const SpaceOpenRoomSlot = deferredComponent(
  () => import('./space-open-room-slot'),
  'SpaceOpenRoomSlot',
  { fallback: () => null }
);

/**
 * A person is present in the space they are viewing. A host stays available
 * while their app is online, including in the lobby. Guests stepping out
 * suspend their connection while keeping membership and saved commands.
 */
export function SpaceOpenRoomsProvider(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const sessions = useOpenSpaceSessionIds();
  const stableIds = createMemo<readonly string[]>((previous) =>
    sessions.isLoading() ? (previous ?? []) : sessions.spaceIds()
  );
  const mountedIds = createMemo(() => {
    if (sessions.isLoading()) {
      return Array.from(new Set([...stableIds(), ...sessions.spaceIds()]));
    }
    return sessions.spaceIds();
  });

  return (
    <SpaceOpenRoomsStoreProvider>
      <SpaceOpenRoomSlots spaceIds={mountedIds()} />
      {props.children}
    </SpaceOpenRoomsStoreProvider>
  );
}

function SpaceOpenRoomSlots(props: {
  readonly spaceIds: readonly string[];
}): JSX.Element {
  const rooms = useSpaceOpenRooms();
  const clearPending = useSpaceOpenRoomsPendingClear();
  const deviceId = useMyDeviceId();
  let previousIds = new Set<string>();
  const viewedIds = createMemo(() =>
    Array.from(new Set([...props.spaceIds, ...rooms.viewingIds()]))
  );
  createEffect(
    () => ({ currentIds: new Set(props.spaceIds), device: deviceId() }),
    (now) => {
      for (const spaceId of previousIds) {
        if (now.currentIds.has(spaceId)) continue;
        clearPending?.(spaceId);
        rooms.clearClientId(spaceId, now.device);
      }
      previousIds = now.currentIds;
    }
  );
  return (
    <For each={viewedIds()}>
      {(spaceId) => (
        <SpaceRoomCandidate
          spaceId={spaceId}
          isOpen={props.spaceIds.includes(spaceId)}
        />
      )}
    </For>
  );
}

function SpaceRoomCandidate(props: {
  readonly spaceId: string;
  readonly isOpen: boolean;
}): JSX.Element {
  const rooms = useSpaceOpenRooms();
  const myId = useMyId();
  const host = useSpaceColumn(() => props.spaceId, SpaceField.hostMemberId);
  const feedback = useMutationFeedback('joinSpace', () => ({
    spaceId: props.spaceId,
  }));
  const admitted = createMemo(
    () =>
      props.isOpen &&
      (host.value() === myId() ||
        feedback() === null ||
        feedback()?.status === 'confirmed')
  );
  const preview = useSpaceJoinSnapshot(
    () => props.spaceId,
    () => true
  );
  const moduleReady = useSpaceModuleReady();
  const ensureGamesLoaded = useEnsureGamesLoaded();
  const needsRoom = createMemo(
    () =>
      (props.isOpen && host.value() === myId()) ||
      (rooms.viewingIds().has(props.spaceId) &&
        (props.isOpen || preview().status === 'live'))
  );
  createEffect(
    () => needsRoom() && !moduleReady(),
    (pending) => {
      if (pending) ensureGamesLoaded();
    }
  );
  return (
    <Show when={moduleReady() && needsRoom()}>
      <Show
        when={admitted()}
        fallback={
          <SpaceOpenRoomSlot spaceId={props.spaceId} admitted={false} />
        }
      >
        <SpaceOpenRoomSlot spaceId={props.spaceId} admitted />
      </Show>
    </Show>
  );
}
