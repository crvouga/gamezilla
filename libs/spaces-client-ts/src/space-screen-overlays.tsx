import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { isViewingSpaceClient } from '@libs/spaces-device-shared-ts/space-presence-client-id';
import { NoteActivity } from '@libs/spaces-shared-ts/space-activity';
import type { SpaceFeedItem } from '@libs/spaces-shared-ts/space-feed';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { createHeldValue } from '@pkgs/game-ui-client-ts/held-value';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';
import { RemoveSpacePersonModal } from './remove-space-person-modal';
import { RenameSpaceModal } from './rename-space-modal';
import { SpaceActivitySheet } from './space-activity-sheet';
import { SpaceManagement } from './space-management';
import {
  SPACE_SETTINGS_HOME,
  type SpaceManagementPage,
  useSpaceManagement,
} from './space-management-context';
import type { SpacePerson } from './space-person-view';
import { useSpaceRoomClientId } from './space-room-context';
import { useSpaceCan } from './use-space-can';
import type { SpaceFeedLine } from './use-space-feed-words';
import { useSpaceRoomDispatch } from './use-space-room-selector';

export function useSpaceOverlays() {
  const clock = useClock();
  const [page, navigate] = useSpaceManagement();
  const dispatch = useSpaceRoomDispatch();
  const clientId = useSpaceRoomClientId();
  const [removing, setRemoving] = createSignal<SpacePerson | null>(null);
  function openMembers(): void {
    const id = clientId();
    if (id !== null && isViewingSpaceClient(id)) {
      dispatch(NoteActivity({ clientId: id, at: clock.now() }));
    }
    navigate({ area: 'people', tab: 'people' });
  }
  const [activityOpen, setActivityOpen] = createSignal(false);
  return {
    page,
    navigate,
    activityOpen,
    openActivity: () => setActivityOpen(true),
    closeActivity: () => setActivityOpen(false),
    openMembers,
    removing,
    setRemoving,
    openSharing: () => navigate({ area: 'people', tab: 'sharing' }),
    openSettings: (canManage: boolean) =>
      navigate(SPACE_SETTINGS_HOME[canManage ? 'manager' : 'member']),
  };
}

export type SpaceOverlays = ReturnType<typeof useSpaceOverlays>;

function shownPage(
  current: SpaceManagementPage | null,
  canManage: boolean
): SpaceManagementPage | null {
  if (current?.area !== 'settings' || current.tab !== 'general') return current;
  return canManage ? current : SPACE_SETTINGS_HOME.member;
}

function useCloseOnHandoff(overlays: SpaceOverlays, closeRename: () => void) {
  const session = useSpaceSessionStatus();
  createEffect(
    () => session?.following,
    (following) => {
      if (!following) return;
      overlays.navigate(null);
      overlays.setRemoving(null);
      closeRename();
    }
  );
}

export function SpaceScreenOverlays(props: {
  readonly spaceId: string;
  readonly spaceName: string;
  readonly canManage: boolean;
  readonly overlays: SpaceOverlays;
  readonly feed: {
    readonly items: () => readonly SpaceFeedItem[];
    readonly describe: (item: SpaceFeedItem) => SpaceFeedLine;
  };
}): JSX.Element {
  const canRename = useSpaceCan(() => props.spaceId, PERMISSION.spacesRename);
  const [renaming, setRenaming] = createSignal(false);
  useCloseOnHandoff(props.overlays, () => setRenaming(false));
  const page = () => shownPage(props.overlays.page(), props.canManage);
  const removed = createHeldValue(props.overlays.removing);
  const editing = () =>
    page()?.area === 'settings' && canRename() && renaming();
  return (
    <>
      <Show when={!editing() && page()}>
        {(current) => (
          <SpaceManagement
            spaceId={props.spaceId}
            spaceName={props.spaceName}
            page={current()}
            onNavigate={props.overlays.navigate}
            onClose={() => props.overlays.navigate(null)}
            onRename={canRename() ? () => setRenaming(true) : undefined}
            canManage={props.canManage}
          />
        )}
      </Show>
      <Show when={props.overlays.activityOpen()}>
        <SpaceActivitySheet
          items={props.feed.items()}
          describe={props.feed.describe}
          onClose={props.overlays.closeActivity}
        />
      </Show>
      <RenameSpaceModal
        spaceId={props.spaceId}
        visible={editing()}
        onClose={() => setRenaming(false)}
      />
      <Show when={removed()} keyed>
        {(person) => (
          <RemoveSpacePersonModal
            spaceId={props.spaceId}
            person={person}
            visible={props.overlays.removing() !== null}
            onClose={() => props.overlays.setRemoving(null)}
          />
        )}
      </Show>
    </>
  );
}
