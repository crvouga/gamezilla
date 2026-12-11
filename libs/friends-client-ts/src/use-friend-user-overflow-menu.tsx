import type { FriendshipStatus } from '@libs/friends-shared-ts/friends-types';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { LockIcon, ShareIcon, XIcon } from '@pkgs/ui-root-client-ts/icons';
import { type Accessor, createMemo } from 'solid-js';

type FriendUserMenuAction = {
  readonly id: string;
  readonly type: 'default' | 'destructive';
  readonly icon: IconComponent;
  readonly label: string;
  readonly onPress: () => void;
  readonly endsGroup?: true;
  readonly dataSet: { readonly testid: string };
};

export function useFriendUserOverflowMenu({
  status,
  onRemove,
  onBlock,
  username,
  onShare,
}: {
  readonly status: Accessor<FriendshipStatus>;
  readonly onRemove: () => void;
  readonly onBlock: () => void;
  readonly username: Accessor<string>;
  readonly onShare: Accessor<(() => void) | undefined>;
}) {
  const { t } = useLingui();

  return createMemo((): FriendUserMenuAction[] => {
    const user = username();
    const block: FriendUserMenuAction = {
      id: 'block',
      type: 'destructive',
      icon: LockIcon,
      label: t`Block`,
      onPress: onBlock,
      endsGroup: true,
      dataSet: { testid: Handles.friendBlock(user) },
    };
    if (status() === 'blocked_by_me' || status() === 'blocked_by_them') {
      return [];
    }
    const share = onShare();
    const sharing: FriendUserMenuAction[] =
      share === undefined
        ? []
        : [
            {
              id: 'share',
              type: 'default',
              icon: ShareIcon,
              label: t`Share profile`,
              onPress: share,
              dataSet: { testid: 'friend-profile-share-menu' },
            },
          ];
    if (status() !== 'friends') return [...sharing, block];
    return [
      ...sharing,
      {
        id: 'remove',
        type: 'default',
        icon: XIcon,
        label: t`Remove friend`,
        onPress: onRemove,
        dataSet: { testid: Handles.friendRemove(user) },
      },
      block,
    ];
  });
}
