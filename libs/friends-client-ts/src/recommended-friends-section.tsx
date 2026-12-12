import {
  type FriendRecommendationReason,
  type RecommendedFriend,
  recommendedFriends,
} from '@libs/friends-shared-ts/recommended-friends-query';
import { sendFriendRequestMutation } from '@libs/friends-shared-ts/send-friend-request-mutation';
import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { placeText, usernameLabel } from '@libs/moderation-shared-ts/display';
import { DeviceAvatar } from '@libs/profile-client-ts/device-avatar';
import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { queryRegion } from '@pkgs/sync-engine-client-ts/query-region';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { UserPlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuList } from '@pkgs/ui-root-client-ts/menu-list';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show } from 'solid-js';

function useReasonLabel(): (reason: FriendRecommendationReason) => string {
  const { t } = useLingui();
  const moderation = useModeration();
  return (r) => {
    const place = () => placeText(moderation(), r.label, r.code);
    const inPlace = (fallback: string) => {
      const name = place();
      return name === null ? fallback : t`In ${name}`;
    };
    const map: Record<FriendRecommendationReason['code'], () => string> = {
      mutual_friends: () =>
        (r.count ?? 1) === 1
          ? t`1 mutual friend`
          : t`${String(r.count ?? 1)} mutual friends`,
      played_together: () => t`Played together`,
      shared_space: () => t`Shared a space`,
      nearby: () => t`${String(r.count ?? 0)} km away`,
      same_city: () => inPlace(t`Same city`),
      same_region: () => inPlace(t`Same region`),
      same_country: () => inPlace(t`Same country`),
      same_play_style: () => t`Similar play style`,
    };
    return map[r.code]();
  };
}

/** One suggested person: their own avatar, name, why, and Add friend. */
export function RecommendedFriendCard(props: {
  readonly person: RecommendedFriend;
  readonly sent: boolean;
  readonly onOpen: () => void;
  readonly onAdd: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const label = useReasonLabel();
  const moderation = useModeration();
  const name = () =>
    usernameLabel(moderation(), props.person.username, props.person.userId);
  const why = (): string => props.person.reasons.map(label).join(' · ');
  return (
    <MenuRow
      leading={
        <DeviceAvatar
          avatarConfig={parseAvatarConfig(props.person.avatarConfig)}
          seedFallback={props.person.userId}
          name={name()}
          size="md"
        />
      }
      title={name() || props.person.userId}
      caption={
        why() === '' ? undefined : (
          <Text variant="inherit" lines={1}>
            {why()}
          </Text>
        )
      }
      hideChevron
      onClick={props.onOpen}
      accessory={
        <Button
          title={props.sent ? t`Request sent` : t`Add friend`}
          size="sm"
          intent="neutral"
          variant="outline"
          icon={UserPlusIcon}
          disabled={props.sent}
          onClick={props.onAdd}
          dataSet={{ testid: `recommended-friend-add-${props.person.userId}` }}
        />
      }
    />
  );
}

/**
 * "People you may know" on the person's own Friends tab, presentational:
 * one row per suggestion with why it was suggested and Add friend (Request
 * sent once sent). Nothing while there is nobody to suggest.
 */
export function RecommendedFriendsView(props: {
  readonly people: readonly RecommendedFriend[];
  readonly sentIds: ReadonlySet<string>;
  readonly onOpen: (userId: string) => void;
  readonly onAdd: (userId: string) => void;
}): JSX.Element {
  return (
    <Show when={props.people.length > 0}>
      <StackVertical gap="sm" testId="recommended-friends-section">
        <H2 size="subtitle">
          <Trans>People you may know</Trans>
        </H2>
        <MenuList>
          <For each={props.people}>
            {(person) => (
              <RecommendedFriendCard
                person={person}
                sent={props.sentIds.has(person.userId)}
                onOpen={() => props.onOpen(person.userId)}
                onAdd={() => props.onAdd(person.userId)}
              />
            )}
          </For>
        </MenuList>
      </StackVertical>
    </Show>
  );
}

/** {@link RecommendedFriendsView} from the synced suggestions, sending requests on Add. */
export function RecommendedFriendsSection(): JSX.Element {
  const router = useRouter();
  const query = createQuery(recommendedFriends, () => ({ limit: 8 }));
  const region = createMemo(() => queryRegion(query(), (val) => val));
  const mutations = useMutationClient();
  const createId = useCreateId();
  const [sentIds, setSentIds] = createSignal<ReadonlySet<string>>(new Set());

  const items = (): readonly RecommendedFriend[] => {
    const r = region();
    return r.kind === 'ready' ? r.values.recommendations : [];
  };

  const onAdd = (userId: string) => {
    setSentIds((prev) => new Set([...prev, userId]));
    void mutations.mutate(sendFriendRequestMutation, {
      requestId: createId(),
      toUserId: userId,
    });
  };

  return (
    <RecommendedFriendsView
      people={items()}
      sentIds={sentIds()}
      onOpen={(userId) => router.push(`/profile/user/${userId}`)}
      onAdd={onAdd}
    />
  );
}
