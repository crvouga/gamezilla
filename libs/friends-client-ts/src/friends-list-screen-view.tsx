import type { Friend } from '@libs/friends-shared-ts/friends-types';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { CollectionScreen } from '@pkgs/ui-root-client-ts/collection-screen';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { FriendsArt } from '@pkgs/ui-root-client-ts/illustration';

import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { ScreenBaseAction } from '@pkgs/ui-root-client-ts/screen-base-types';
import { ScreenBodyVirtualList } from '@pkgs/ui-root-client-ts/screen-body-virtual-list';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { VirtualListPanelPlace } from '@pkgs/ui-root-client-ts/virtual-list';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import { FriendRowDisclosure, FriendUserRow } from './friend-user-row';

export type FriendsListStatus = 'loading' | 'failed' | 'ready';

export type FriendsListScreenViewProps = {
  readonly status: FriendsListStatus;
  /** Accepted friends, in display order. Shown whenever non-empty. */
  readonly friends: readonly Friend[];
  /** Set when the person may not use friends; replaces the whole list. */
  readonly denial?: DenialView | undefined;
  /** Inline notice for a refused friend change, above the list. */
  readonly notice?: JSX.Element;
  /** What the friend is doing, under their name (the room they host or are in). */
  readonly friendStatus?: ((friend: Friend) => JSX.Element) | undefined;
  /**
   * The row's one control, such as Join for their live space. A row without
   * one ends in a chevron instead.
   */
  readonly friendTrailing?: ((friend: Friend) => JSX.Element) | undefined;
  /**
   * Whether the friend is in a live space now. Given, and someone is, the
   * list is two titled groups: "Playing now" (in the order given, which
   * keeps friends in one room together) and "Everyone else".
   */
  readonly playing?: ((friend: Friend) => boolean) | undefined;
  /**
   * Desktop context beside the list, such as the friend requests waiting
   * on an answer: never a second copy of a row's own control (Join is on
   * the friend's row). A phone shows the list alone, so nothing here may be
   * the only way to reach something.
   */
  readonly aside?: JSX.Element | undefined;
  /**
   * The phone's way to what the desktop column holds, at the top of the
   * list: an entry to the friend requests waiting. A desktop never shows
   * it, so the requests are never listed twice.
   */
  readonly requests?: JSX.Element | undefined;
  readonly onOpenFriend: (friend: Friend) => void;
  readonly onFindFriends: () => void;
  readonly onRetry: () => void;
};

const BREADCRUMBS = () => [
  { name: <Trans>Profile</Trans>, href: '/profile' },
  { name: <Trans>Friends</Trans> },
];

function FriendsEmptyState(props: { onFindFriends: () => void }): JSX.Element {
  const { t } = useLingui();
  return (
    <EmptyState
      icon={FriendsArt}
      title={<Trans>No friends yet</Trans>}
      body={
        <Trans>Search for people by username to send a friend request.</Trans>
      }
      action={{ label: t`Find friends`, onClick: () => props.onFindFriends() }}
      dataSet={{ testid: Handles.friendsEmpty }}
    />
  );
}

const ROW_AVATAR_SIZE = 'md';
const ROW_ESTIMATE = 56;

function FriendsListRow(props: {
  readonly friend: Friend;
  readonly status: JSX.Element | undefined;
  readonly trailing: JSX.Element | undefined;
  readonly onOpen: () => void;
}): JSX.Element {
  return (
    <StackVertical paddingX="lg">
      <FriendUserRow
        profile={props.friend}
        onPress={() => props.onOpen()}
        friendsListHandle
        avatarSize={ROW_AVATAR_SIZE}
        subtitle={props.status}
        trailing={props.trailing ?? <FriendRowDisclosure />}
      />
    </StackVertical>
  );
}

type FriendsListItem =
  | {
      readonly kind: 'heading';
      readonly key: string;
      readonly group: 'playing' | 'others';
      readonly leading: boolean;
    }
  | {
      readonly kind: 'friend';
      readonly key: string;
      readonly friend: Friend;
      readonly place: VirtualListPanelPlace;
    };

function placeIn(index: number, count: number): VirtualListPanelPlace {
  if (count === 1) return 'only';
  if (index === 0) return 'first';
  return index === count - 1 ? 'last' : 'middle';
}

function pushGroup(
  out: FriendsListItem[],
  group: 'playing' | 'others' | null,
  friends: readonly Friend[]
): void {
  if (friends.length === 0) return;
  if (group !== null) {
    out.push({
      kind: 'heading',
      key: `group:${group}`,
      group,
      leading: out.length === 0,
    });
  }
  friends.forEach((friend, index) => {
    out.push({
      kind: 'friend',
      key: friend.userId,
      friend,
      place: placeIn(index, friends.length),
    });
  });
}

export function friendsListItems(
  friends: readonly Friend[],
  playing: ((friend: Friend) => boolean) | undefined
): FriendsListItem[] {
  const now = playing === undefined ? [] : friends.filter(playing);
  const out: FriendsListItem[] = [];
  if (now.length === 0 || playing === undefined) {
    pushGroup(out, null, friends);
    return out;
  }
  pushGroup(out, 'playing', now);
  pushGroup(
    out,
    'others',
    friends.filter((friend) => !playing(friend))
  );
  return out;
}

function GroupHeading(props: {
  readonly group: 'playing' | 'others';
  readonly leading: boolean;
}): JSX.Element {
  return (
    <StackVertical
      paddingTop={props.leading ? 'none' : 'lg'}
      paddingBottom="sm"
      testId={`friends-group-${props.group}`}
    >
      <H2 size="label" tone="secondary">
        <Show
          when={props.group === 'playing'}
          fallback={<Trans>Everyone else</Trans>}
        >
          <Trans>Playing now</Trans>
        </Show>
      </H2>
    </StackVertical>
  );
}

function FriendsListPlaceholder(
  props: Pick<
    FriendsListScreenViewProps,
    'status' | 'onFindFriends' | 'onRetry'
  >
): JSX.Element {
  return (
    <Switch
      fallback={<FriendsEmptyState onFindFriends={props.onFindFriends} />}
    >
      <Match when={props.status === 'loading'}>
        <LoadingState />
      </Match>
      <Match when={props.status === 'failed'}>
        <ErrorState
          title={<Trans>Your friends could not be loaded</Trans>}
          body={<Trans>Check your connection and try again.</Trans>}
          retry={{ onClick: () => props.onRetry() }}
          dataSet={{ testid: 'friends-load-error' }}
        />
      </Match>
    </Switch>
  );
}

function useFindFriendsAction(
  props: Pick<FriendsListScreenViewProps, 'friends' | 'onFindFriends'>
) {
  const { t } = useLingui();
  return createMemo((): readonly ScreenBaseAction[] =>
    props.friends.length > 0
      ? [
          {
            type: 'default',
            label: t`Find friends`,
            onClick: () => props.onFindFriends(),
            overflow: 'never',
          },
        ]
      : []
  );
}

function renderFriendsListItem(
  props: FriendsListScreenViewProps,
  item: FriendsListItem
): JSX.Element {
  return (
    <Show
      when={item.kind === 'friend' ? item.friend : undefined}
      keyed
      fallback={
        <Show when={item.kind === 'heading' ? item : undefined}>
          {(heading) => (
            <GroupHeading group={heading().group} leading={heading().leading} />
          )}
        </Show>
      }
    >
      {(friend) => (
        <FriendsListRow
          friend={friend}
          status={props.friendStatus?.(friend)}
          trailing={props.friendTrailing?.(friend)}
          onOpen={() => props.onOpenFriend(friend)}
        />
      )}
    </Show>
  );
}

function DeniedFriendsScreen(props: { denial: DenialView }): JSX.Element {
  return (
    <CollectionScreen
      screenId="friends-permission-gate"
      breadcrumbs={BREADCRUMBS()}
    >
      <DenialSurfaceView denial={props.denial} />
    </CollectionScreen>
  );
}

/**
 * `/profile/friends`, presentational: the accepted friends list with Find
 * friends in the header (while anyone plays, "Playing now" with friends in
 * one room side by side, as the container orders them, over "Everyone
 * else"), a desktop column of friend requests (on a phone, an entry
 * to them at the top of the list instead), and its loading,
 * failed, empty and permission-denied states. Data and navigation arrive as props;
 * `FriendsListScreen` wires them to the sync engine.
 */
export function FriendsListScreenView(
  props: FriendsListScreenViewProps
): JSX.Element {
  const headerActions = useFindFriendsAction(props);
  const mode = useLayoutMode();
  const items = createMemo(() =>
    friendsListItems(props.friends, props.playing)
  );
  return (
    <Show
      when={props.denial}
      fallback={
        <CollectionScreen
          screenId="friends-list"
          breadcrumbs={BREADCRUMBS()}
          actions={headerActions()}
          keepsActionRow
          controls={
            <>
              {props.notice}
              <Show when={mode() === 'compact'}>{props.requests}</Show>
            </>
          }
          aside={props.aside}
        >
          <Show
            when={items().length > 0}
            fallback={
              <FriendsListPlaceholder
                status={props.status}
                onFindFriends={props.onFindFriends}
                onRetry={props.onRetry}
              />
            }
          >
            <ScreenBodyVirtualList
              items={items()}
              keyExtractor={(item) => item.key}
              estimateSize={ROW_ESTIMATE}
              panelGroups={(item) =>
                item.kind === 'friend' ? item.place : 'heading'
              }
              renderItem={(item) => renderFriendsListItem(props, item)}
            />
          </Show>
        </CollectionScreen>
      }
    >
      {(denial) => <DeniedFriendsScreen denial={denial()} />}
    </Show>
  );
}
