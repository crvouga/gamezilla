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

/** Everything a space card shows about `spaceId`, plus whether it ended. */
export type SpaceCardRead = SpaceCardData & { readonly ended: boolean };

/**
 * Who is in the space besides its host, and whether the host is: the
 * people its People list counts, from the room this device holds for it
 * on any screen. Their profiles are kept synced so each has a name and a
 * face.
 */
function useSpaceCardPeople(spaceId: Accessor<string>) {
  const hostId = useSpaceColumn(spaceId, SpaceField.hostMemberId);
  const present = useOpenSpacePeople(spaceId);
  const guestIds = createMemo(
    () =>
      present()
        .map((person) => person.id)
        .filter((id) => id !== hostId()),
    { equals: (a, b) => a.join('\n') === b.join('\n') }
  );
  useSyncedProfiles(guestIds);
  return {
    guests: useSpacePeople(guestIds),
    hostHere: createMemo(() =>
      present().some((person) => person.id === hostId())
    ),
  };
}

/** Reads one space for {@link SpaceCardView} and the join prompt's summary. */
export function useSpaceCardData(
  spaceId: Accessor<string>
): Accessor<SpaceCardRead> {
  const endedAt = useSpaceColumn(spaceId, SpaceField.endedAt);
  const title = useSpaceDisplayTitle(spaceId);
  const host = useSpaceHostMembershipDisplay(spaceId);
  const hostPerson = useSpacePerson(() => host()?.profileId ?? null);
  const hostUsername = useSpaceHostUsername(spaceId);
  const isOpen = useIsSpaceOpenLocally(spaceId);
  const presence = useSpacePresence(spaceId);
  const people = useSpaceCardPeople(spaceId);
  const myId = useMyId();
  return createMemo((): SpaceCardRead => {
    const ended = endedAt() !== null;
    return {
      spaceId: spaceId(),
      title: title(),
      host: hostPerson(),
      hostUsername: hostUsername(),
      badge: ended ? 'none' : isOpen() ? 'current' : 'live',
      active: presence().status === 'active',
      hostedByViewer: myId().length > 0 && host()?.profileId === myId(),
      viewerId: myId().length > 0 ? myId() : undefined,
      hostHere: people.hostHere(),
      guests: people.guests(),
      ended,
    };
  });
}
