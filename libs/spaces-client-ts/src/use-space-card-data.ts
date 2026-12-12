import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useSyncedProfiles } from '@libs/profile-client-ts/use-synced-profiles';
import { type Accessor, createMemo } from 'solid-js';
import { useGamesRegistry } from './games-registry-context';
import { useSpacePresence } from './public-use-space-presence';
import type { SpaceCardData } from './space-card-view';
import { useOpenSpacePeople } from './use-open-space-presence';
import { useIsSpaceOpenLocally } from './use-open-space-session-ids';
import { useSpaceCan } from './use-space-can';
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
  const games = useGamesRegistry();
  const guestIds = createMemo(
    () =>
      present
        .people()
        .map((person) => person.id)
        .filter((id) => id !== hostId.value()),
    { equals: (a, b) => a.join('\n') === b.join('\n') }
  );
  useSyncedProfiles(guestIds);
  const game = createMemo(() => {
    const id = present.selectedGameId();
    return id === null ? undefined : games.find((each) => each.id === id);
  });
  const gameTitle = createMemo(() => {
    const playing = game();
    if (playing === undefined) return null;
    return playing.mode?.game ?? playing.presentation?.name() ?? playing.title;
  });
  return {
    guests: useSpacePeople(guestIds),
    hostHere: createMemo(() =>
      present.people().some((person) => person.id === hostId.value())
    ),
    gameTitle,
    gameMotif: () => game()?.motif ?? null,
    isLoading: () => hostId.isLoading() || present.isLoading(),
  };
}

function useSpaceCardCapabilities(
  spaceId: Accessor<string>,
  stopped: Accessor<boolean>
) {
  const stop = useSpaceCan(spaceId, PERMISSION.spacesStop);
  const leave = useSpaceCan(spaceId, PERMISSION.spacesLeave);
  const rename = useSpaceCan(spaceId, PERMISSION.spacesRename);
  return () => {
    const canStop = !stopped() && stop();
    return {
      canStop,
      canLeave: !stopped() && !canStop && leave(),
      canRename: !stopped() && rename(),
    };
  };
}

export function useSpaceCardData(
  spaceId: Accessor<string>
): Accessor<SpaceCardRead> {
  const stoppedAt = useSpaceColumn(spaceId, SpaceField.stoppedAt);
  const createdAt = useSpaceColumn(spaceId, SpaceField.createdAt);
  const title = useSpaceDisplayTitle(spaceId);
  const host = useSpaceHostMembershipDisplay(spaceId);
  const hostPerson = useSpacePerson(() => host()?.profileId ?? null);
  const hostUsername = useSpaceHostUsername(spaceId);
  const isOpen = useIsSpaceOpenLocally(spaceId);
  const presence = useSpacePresence(spaceId);
  const people = useSpaceCardPeople(spaceId);
  const myId = useMyId();
  const capabilitiesOf = useSpaceCardCapabilities(
    spaceId,
    () => stoppedAt.value() !== null
  );
  return createMemo((): SpaceCardRead => {
    const stopped = stoppedAt.value() !== null;
    const currentPresence = presence();
    const hostedByViewer = myId().length > 0 && host()?.profileId === myId();
    const capabilities = capabilitiesOf();
    return {
      spaceId: spaceId(),
      title: title(),
      host: hostPerson(),
      hostUsername: storedText(hostUsername.username()),
      badge: stopped ? 'none' : isOpen() ? 'current' : 'live',
      active: currentPresence.status === 'active',
      hostedByViewer,
      viewerId: myId().length > 0 ? myId() : undefined,
      hostHere: people.hostHere(),
      guests: people.guests(),
      gameTitle: people.gameTitle(),
      gameMotif: people.gameMotif(),
      startedAt: createdAt.value(),
      ...capabilities,
      stopped,
      loading:
        stoppedAt.isLoading() ||
        createdAt.isLoading() ||
        hostUsername.isLoading() ||
        people.isLoading(),
    };
  });
}
