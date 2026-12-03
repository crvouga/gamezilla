import { useMyDeviceId, useMyId } from '@libs/auth-client-ts/use-current-user';
import { useSyncedProfiles } from '@libs/profile-client-ts/use-synced-profiles';
import { resolveSpaceHostProfileId } from '@libs/spaces-shared-ts/resolve-space-host-profile-id';
import { type Accessor, createMemo } from 'solid-js';
import { SpaceField, useSpaceColumn } from './use-space-column';

export type SpaceHostMembershipDisplay = {
  readonly deviceId: string;
  readonly membershipId: string;
  readonly profileId: string;
  readonly deviceLabel: string | null;
};

export function useSpaceHostMembershipDisplay(
  spaceId: string | Accessor<string>
): Accessor<SpaceHostMembershipDisplay | null> {
  const hostMemberId = useSpaceColumn(spaceId, SpaceField.hostMemberId);
  const hostAccountId = useSpaceColumn(spaceId, SpaceField.hostAccountId);
  const hostId = useSpaceColumn(spaceId, SpaceField.hostId);
  const myDeviceId = useMyDeviceId();
  const myId = useMyId();
  const host = createMemo(() => {
    if (
      hostMemberId.isLoading() ||
      hostAccountId.isLoading() ||
      hostId.isLoading()
    )
      return null;
    const deviceColumn = hostId.value();
    let profileId = resolveSpaceHostProfileId(
      hostMemberId.value(),
      hostAccountId.value()
    );
    if (
      profileId === null &&
      deviceColumn !== null &&
      deviceColumn.length > 0 &&
      deviceColumn === myDeviceId() &&
      myId().length > 0
    ) {
      profileId = myId();
    }
    if (profileId === null) return null;
    return {
      deviceId: profileId,
      membershipId: profileId,
      profileId,
      deviceLabel: null,
    };
  });
  useSyncedProfiles(() => {
    const id = host()?.profileId;
    return id === undefined ? [] : [id];
  });
  return host;
}
