import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { createHeldValue } from '@pkgs/game-ui-client-ts/held-value';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show } from 'solid-js';
import { RemoveSpacePersonModal } from './remove-space-person-modal';
import {
  SpaceManagementView,
  type SpaceManagementViewProps,
} from './space-management-view';
import { SpaceMemberRoster } from './space-member-roster';
import type { SpacePerson } from './space-person-view';
import { SpaceShareAddPeople } from './space-share-add-people';
import { SpaceSharingPanel } from './space-sharing-panel';
import { useSpaceCan } from './use-space-can';
import { useSpaceHostMembershipDisplay } from './use-space-host-membership-display';
import { useSpacePeople } from './use-space-people';
import { useSpaceUserEntries } from './use-space-user-entries';

type Props = Pick<
  SpaceManagementViewProps,
  'page' | 'spaceName' | 'onNavigate' | 'onClose' | 'onRename' | 'canManage'
> & { readonly spaceId: string };

function spaceShareUrl(origin: string | undefined, spaceId: string): string {
  if (origin !== undefined && origin.length > 0) {
    return `${origin}/space/${spaceId}`;
  }
  return `/space/${spaceId}`;
}

function SpaceSharingTab(props: {
  readonly spaceId: string;
  readonly onRemovePerson: (person: SpacePerson) => void;
}): JSX.Element {
  const env = useOptionalClientEnv();
  const myId = useMyId();
  const canManageMembers = useSpaceCan(
    () => props.spaceId,
    PERMISSION.spacesManageMembers
  );
  const { entries, isLoading } = useSpaceUserEntries(() => props.spaceId);
  const people = useSpacePeople(() => entries().map((e) => e.userId));
  const listedIds = createMemo(() => new Set(entries().map((e) => e.userId)));
  const host = useSpaceHostMembershipDisplay(() => props.spaceId);
  return (
    <SpaceSharingPanel
      onCopyLink={async () => {
        await env?.clipboard.writeText(
          spaceShareUrl(env.origin(), props.spaceId)
        );
      }}
      canManage={canManageMembers()}
      addPeople={
        <SpaceShareAddPeople spaceId={props.spaceId} listedIds={listedIds()} />
      }
      peopleStatus={isLoading() ? 'loading' : 'ready'}
      people={people()}
      hostId={host()?.profileId ?? null}
      viewerId={myId() === '' ? undefined : myId()}
      onRemovePerson={props.onRemovePerson}
    />
  );
}

/**
 * The shared People and Settings pages with live space data. Removing a
 * person asks in a dialog of its own, over the page.
 */
export function SpaceManagement(props: Props): JSX.Element {
  const session = useSpaceSessionStatus();
  const presenceOnly = () =>
    session?.following || (props.page.area === 'people' && session?.paused);
  const [removing, setRemoving] = createSignal<SpacePerson | null>(null);
  const removed = createHeldValue(removing);
  return (
    <>
      <SpaceManagementView
        {...props}
        presenceOnly={presenceOnly()}
        people={
          <SpaceMemberRoster
            spaceId={props.spaceId}
            visible={props.page.tab === 'people'}
            onShare={
              session?.readOnly
                ? undefined
                : () =>
                    props.onNavigate({ area: props.page.area, tab: 'sharing' })
            }
            onRemove={
              session?.readOnly ? undefined : (person) => setRemoving(person)
            }
          />
        }
        sharing={
          <SpaceSharingTab
            spaceId={props.spaceId}
            onRemovePerson={(person) => setRemoving(person)}
          />
        }
      />
      <Show when={removed()} keyed>
        {(person) => (
          <RemoveSpacePersonModal
            spaceId={props.spaceId}
            person={person}
            visible={removing() !== null}
            onClose={() => setRemoving(null)}
          />
        )}
      </Show>
    </>
  );
}
