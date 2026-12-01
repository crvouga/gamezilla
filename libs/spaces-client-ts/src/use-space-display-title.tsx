import { useMyDeviceId, useMyId } from '@libs/auth-client-ts/use-current-user';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import {
  spaceTitleText,
  usernameText,
} from '@libs/moderation-shared-ts/display';
import { useProfileRow } from '@libs/profile-client-ts/public-use-profile-row';
import { resolveSpaceFallbackTitleParts } from '@libs/spaces-shared-ts/resolve-space-fallback-title-parts';
import { resolveSpaceTitleUsername } from '@libs/spaces-shared-ts/resolve-space-title-username';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { type Accessor, createMemo } from 'solid-js';
import { SpaceField, useSpaceColumn } from './use-space-column';
import { useSpaceHostMembershipDisplay } from './use-space-host-membership-display';

export type SpaceTitleRead = {
  readonly known: Accessor<string | null>;
  readonly isLoading: Accessor<boolean>;
};

export function useSpaceDisplayTitle(
  spaceId: string | Accessor<string>
): Accessor<string> {
  const { t } = useLingui();
  const title = useSpaceTitleRead(spaceId);
  return createMemo(() => {
    const known = title.known();
    if (known !== null) return known;
    return title.isLoading() ? '' : t`Space`;
  });
}

export function useKnownSpaceTitle(
  spaceId: string | Accessor<string>
): Accessor<string | null> {
  return useSpaceTitleRead(spaceId).known;
}

function useSpaceTitleRead(spaceId: string | Accessor<string>): SpaceTitleRead {
  const { t } = useLingui();
  const resolvedSpaceId = (): string =>
    typeof spaceId === 'function' ? spaceId() : spaceId;
  const customTitle = useSpaceColumn(spaceId, SpaceField.title);
  const host = useSpaceHostMembershipDisplay(spaceId);
  const hostProfileId = createMemo(() => {
    const id = host()?.profileId;
    return id !== undefined && id.length > 0 ? id : null;
  });
  const myId = useMyId();
  const myDeviceId = useMyDeviceId();
  const hostId = useSpaceColumn(spaceId, SpaceField.hostId);
  const hostRow = useProfileRow(hostProfileId);
  const myRow = useProfileRow(() => (myId().length > 0 ? myId() : null));
  const moderation = useModeration();
  const hostUsername = createMemo(() => {
    const id = hostProfileId();
    return id === null
      ? null
      : usernameText(moderation(), hostRow.row()?.username, id);
  });
  const myUsername = createMemo(() =>
    myId().length > 0
      ? usernameText(moderation(), myRow.row()?.username, myId())
      : null
  );

  const known = createMemo(() => {
    const title = spaceTitleText(
      moderation(),
      customTitle.value(),
      resolvedSpaceId()
    );
    if (title !== null && title.length > 0) {
      return title;
    }
    const parts = resolveSpaceFallbackTitleParts(
      resolveSpaceTitleUsername({
        hostUsername: hostUsername(),
        myUsername: myUsername(),
        hostProfileId: hostProfileId() ?? '',
        myId: myId(),
        hostId: hostId.value(),
        myDeviceId: myDeviceId(),
      })
    );
    if (parts.kind === 'host') {
      return t`${parts.hostName}’s space`;
    }
    return null;
  });
  return {
    known,
    isLoading: () => customTitle.isLoading() || hostId.isLoading(),
  };
}
