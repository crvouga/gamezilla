import { useOptionalClientEnv } from '@libs/app-env-client-ts/client-env-context';
import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal } from 'solid-js';
import { useRemoveSpacePersonStep } from './remove-space-person-step';
import {
  SpaceManagementView,
  type SpaceManagementViewProps,
} from './space-management-view';
import { SpaceMemberRoster } from './space-member-roster';
import type { SpacePerson } from './space-person-view';
import { SpaceShareAddPeople } from './space-share-add-people';
import { SpaceSharingPanel } from './space-sharing-panel';
import { useRemoveSpaceUser } from './use-remove-space-user';
import { useSpaceCan } from './use-space-can';
import { useSpaceHostMembershipDisplay } from './use-space-host-membership-display';
import { useSpacePeople } from './use-space-people';
import { useSpaceUserEntries } from './use-space-user-entries';

type Props = Pick<
  SpaceManagementViewProps,
  'page' | 'spaceName' | 'onNavigate' | 'onClose' | 'onRename'
> & { readonly spaceId: string };

function spaceShareUrl(origin: string | undefined, spaceId: string): string {
  if (origin !== undefined && origin.length > 0) {
    return `${origin}/space/${spaceId}`;
  }
  return `/space/${spaceId}`;
}

function useRemovePersonFlow(spaceId: () => string) {
  const [removing, setRemoving] = createSignal<SpacePerson | null>(null);
  const remove = useRemoveSpaceUser();
  const removal = useRemoveSpacePersonStep({
    get name() {
      return removing()?.name ?? '';
    },
    onClose: () => setRemoving(null),
    operation: () => {
      const person = removing();
      return person === null ? Promise.resolve() : remove(spaceId(), person.id);
    },
  });
  const requestRemove = (person: SpacePerson): void => {
    removal.reset();
    setRemoving(person);
  };
  return { removing, removal, requestRemove };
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

/** The shared People and Settings pages with live space data. */
export function SpaceManagement(props: Props): JSX.Element {
  const { removing, removal, requestRemove } = useRemovePersonFlow(
    () => props.spaceId
  );
  return (
    <SpaceManagementView
      {...props}
      people={
        <SpaceMemberRoster
          spaceId={props.spaceId}
          visible={props.page.tab === 'people'}
          onShare={() =>
            props.onNavigate({ area: props.page.area, tab: 'sharing' })
          }
          onRemove={requestRemove}
        />
      }
      sharing={
        <SpaceSharingTab
          spaceId={props.spaceId}
          onRemovePerson={requestRemove}
        />
      }
      removal={removing() === null ? undefined : removal}
    />
  );
}
