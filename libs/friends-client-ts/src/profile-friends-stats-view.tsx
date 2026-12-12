import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import { FriendsArt } from '@pkgs/ui-root-client-ts/illustration';

import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { FriendProfileAvatar } from './friend-profile-avatar';
import { FriendsCountPlaceholder } from './friends-count-placeholder';
import { FriendsProfileRoute } from './friends-profile-routes';
import { useFriends } from './use-friends';
import { useFriendsProfileNavigation } from './use-friends-profile-chrome';

const FACE_SIZE = 'sm';
const FACES_SHOWN = 4;

/**
 * How many friends, as the number the profile's identity shows beside the
 * name ("Friends 11"): the friends sub owns the count, the profile its
 * place. Until this device has read its friends the number is unknown,
 * so it shows a placeholder rather than a wrong "0".
 */
export function ProfileFriendsCount(): JSX.Element {
  const friendsState = useFriends();
  return (
    <Show
      when={!friendsState.isLoading()}
      fallback={<FriendsCountPlaceholder />}
    >
      <Text variant="label" numeral testId={Handles.profileFriendsCount}>
        {String(friendsState.friends().length)}
      </Text>
    </Show>
  );
}

/**
 * The friends panel's way to the list: their first few faces at its end,
 * so the row reads as people. The count itself is the identity's fact, so
 * the row never says it twice.
 */
export function ProfileFriendsStats(): JSX.Element {
  const navigate = useFriendsProfileNavigation();
  const friendsState = useFriends();

  return (
    <MenuRow
      leading={<FriendsArt />}
      title={<Trans>All friends</Trans>}
      valueArrives
      value={
        <Show when={friendsState.friends().length > 0}>
          <AvatarGroup
            size={FACE_SIZE}
            maxVisible={FACES_SHOWN}
            total={friendsState.friends().length}
            ringColor="surface"
          >
            <For each={friendsState.friends().slice(0, FACES_SHOWN)}>
              {(friend) => (
                <FriendProfileAvatar profile={friend} size={FACE_SIZE} />
              )}
            </For>
          </AvatarGroup>
        </Show>
      }
      onClick={() => navigate(FriendsProfileRoute.Friends)}
      dataSet={{ testid: Handles.profileFriendsStats }}
    />
  );
}
