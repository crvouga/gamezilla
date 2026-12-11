import {
  type FriendRecommendationReason,
  type RecommendedFriend,
  recommendedFriends,
} from '@libs/friends-shared-ts/recommended-friends-query';
import { sendFriendRequestMutation } from '@libs/friends-shared-ts/send-friend-request-mutation';
import { DeviceAvatar } from '@libs/profile-client-ts/device-avatar';
import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { queryRegion } from '@pkgs/sync-engine-client-ts/query-region';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { UserPlusIcon } from '@pkgs/ui-root-client-ts/icons';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, For, Show } from 'solid-js';

function ReasonBadge(props: {
  readonly reason: FriendRecommendationReason;
}): JSX.Element {
  const { t } = useLingui();
  const label = () => {
    const r = props.reason;
    const map: Record<FriendRecommendationReason['code'], () => string> = {
      mutual_friends: () =>
        (r.count ?? 1) === 1
          ? t`1 mutual friend`
          : t`${String(r.count ?? 1)} mutual friends`,
      played_together: () => t`Played together`,
      shared_space: () => t`Shared a space`,
      nearby: () => t`${String(r.count ?? 0)} km away`,
      same_city: () => (r.label ? t`In ${r.label}` : t`Same city`),
      same_region: () => (r.label ? t`In ${r.label}` : t`Same region`),
      same_country: () => (r.label ? t`In ${r.label}` : t`Same country`),
      shared_game: () => (r.label ? t`Plays ${r.label}` : t`Shared game`),
      shared_interest: () =>
        r.label ? t`Likes ${r.label}` : t`Shared interest`,
      same_play_style: () => t`Similar play style`,
    };
    return map[r.code]();
  };
  return <Badge label={label()} intent="neutral" size="sm" />;
}

/** One suggested person: their own avatar, name, reasons and an Add. */
export function RecommendedFriendCard(props: {
  readonly person: RecommendedFriend;
  readonly sent: boolean;
  readonly onOpen: () => void;
  readonly onAdd: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card>
      <StackHorizontal justify="between" align="center" gap="md">
        <Pressable onPress={props.onOpen}>
          <StackHorizontal align="center" gap="md">
            <DeviceAvatar
              avatarConfig={parseAvatarConfig(props.person.avatarConfig)}
              seedFallback={props.person.userId}
              name={props.person.displayName ?? props.person.username}
              size="md"
            />
            <StackVertical gap="xs">
              <P variant="label">
                {props.person.username ?? props.person.userId}
              </P>
              <Show when={props.person.displayName}>
                {(name) => (
                  <P variant="caption" tone="secondary">
                    {name()}
                  </P>
                )}
              </Show>
              <StackHorizontal wrap gap="xs">
                <For each={props.person.reasons}>
                  {(reason) => <ReasonBadge reason={reason} />}
                </For>
              </StackHorizontal>
            </StackVertical>
          </StackHorizontal>
        </Pressable>
        <Button
          title={props.sent ? t`Requested` : t`Add`}
          size="sm"
          intent={props.sent ? 'neutral' : 'primary'}
          variant={props.sent ? 'outline' : 'solid'}
          icon={UserPlusIcon}
          disabled={props.sent}
          onClick={props.onAdd}
          dataSet={{ testid: `recommended-friend-add-${props.person.userId}` }}
        />
      </StackHorizontal>
    </Card>
  );
}

/**
 * "People you may know" on the person's own Friends tab, presentational:
 * one card per suggestion with why it was suggested and Add (Requested once
 * sent). Nothing while there is nobody to suggest.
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
        <StackVertical gap="sm">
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
        </StackVertical>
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
