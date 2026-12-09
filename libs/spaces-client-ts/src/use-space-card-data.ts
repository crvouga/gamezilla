import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { useSyncedProfiles } from '@libs/profile-client-ts/use-synced-profiles';
import { type Accessor, createMemo } from 'solid-js';
import { useSpacePresence } from './public-use-space-presence';
import type { SpaceCardData } from './space-card-view';
import { useOpenSpacePeople } from './use-open-space-presence';
import { useIsSpaceOpenLocally } from './use-open-space-session-ids';
import { SpaceField, useSpaceColumn } from './use-space-column';
import { useSpaceDisplayTitle } from './use-space-display-title';
import { useSpaceHostMembershipDisplay } from './use-space-host-membership-display';
import { useSpaceHostUsername } from './use-space-host-username';
import { useSpacePeople, useSpacePerson } from './use-space-people';

export type SpaceCardRead = SpaceCardData & {
  readonly stopped: boolean;
  readonly loading: boolean;
};

function useSpaceCardPeople(spaceId: Accessor<string>) {
  const hostId = useSpaceColumn(spaceId, SpaceField.hostMemberId);
  const present = useOpenSpacePeople(spaceId);
  const guestIds = createMemo(
    () =>
      present
        .people()
        .map((person) => person.id)
        .filter((id) => id !== hostId.value()),
    { equals: (a, b) => a.join('\n') === b.join('\n') }
  );
  useSyncedProfiles(guestIds);
  return {
    guests: useSpacePeople(guestIds),
    hostHere: createMemo(() =>
      present.people().some((person) => person.id === hostId.value())
    ),
    isLoading: () => hostId.isLoading() || present.isLoading(),
  };
}

export function useSpaceCardData(
  spaceId: Accessor<string>
): Accessor<SpaceCardRead> {
  const stoppedAt = useSpaceColumn(spaceId, SpaceField.stoppedAt);
  const title = useSpaceDisplayTitle(spaceId);
  const host = useSpaceHostMembershipDisplay(spaceId);
  const hostPerson = useSpacePerson(() => host()?.profileId ?? null);
  const hostUsername = useSpaceHostUsername(spaceId);
  const isOpen = useIsSpaceOpenLocally(spaceId);
  const presence = useSpacePresence(spaceId);
  const people = useSpaceCardPeople(spaceId);
  const myId = useMyId();
  return createMemo((): SpaceCardRead => {
    const stopped = stoppedAt.value() !== null;
    return {
      spaceId: spaceId(),
      title: title(),
      host: hostPerson(),
      hostUsername: hostUsername.username(),
      badge: stopped ? 'none' : isOpen() ? 'current' : 'live',
      active: presence().status === 'active',
      hostedByViewer: myId().length > 0 && host()?.profileId === myId(),
      viewerId: myId().length > 0 ? myId() : undefined,
      hostHere: people.hostHere(),
      guests: people.guests(),
      stopped,
      loading:
        stoppedAt.isLoading() || hostUsername.isLoading() || people.isLoading(),
    };
  });
}
