import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import type { PlayStyle } from '@libs/profile-shared-ts/social-types';
import { Plural, Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Chip } from '@pkgs/ui-root-client-ts/chip';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';

function PlayStyleBadge(props: { readonly playStyle: PlayStyle }): JSX.Element {
  const { t } = useLingui();
  const label = () => {
    if (props.playStyle === 'competitive') return t`Competitive`;
    if (props.playStyle === 'social') return t`Social`;
    if (props.playStyle === 'learner') return t`Learner`;
    return t`Casual`;
  };
  return <Badge label={label()} intent="neutral" size="sm" />;
}

function ProfileMetaBadges(props: {
  readonly view: UserProfileViewResult;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackHorizontal wrap gap="xs" align="center">
      <Show when={props.view.isPrivateAccount}>
        <Badge label={t`Private account`} intent="neutral" size="sm" />
      </Show>
      <Show when={props.view.locationLabel}>
        {(loc) => <Badge label={loc()} intent="neutral" size="sm" />}
      </Show>
      <Show when={props.view.distanceKm !== null}>
        <Badge
          label={t`${String(props.view.distanceKm ?? 0)} km away`}
          intent="info"
          size="sm"
        />
      </Show>
      <Show when={props.view.playStyle}>
        {(playStyle) => <PlayStyleBadge playStyle={playStyle()} />}
      </Show>
      <Show when={props.view.mutualFriendsCount > 0}>
        <P variant="caption" tone="secondary">
          <Plural
            value={props.view.mutualFriendsCount}
            one="# mutual friend"
            other="# mutual friends"
          />
        </P>
      </Show>
    </StackHorizontal>
  );
}

function ProfileStatsBar(props: {
  readonly view: UserProfileViewResult;
  readonly hideFriendsCount?: boolean | undefined;
  readonly onSelectTab?:
    | ((tab: 'friends' | 'matches' | 'stats') => void)
    | undefined;
}): JSX.Element {
  const friendsCount = () =>
    props.hideFriendsCount === true ? null : props.view.friendsCount;
  const winRate = () => {
    const { matchesCount, winsCount } = props.view;
    if (matchesCount === null || winsCount === null) return null;
    return matchesCount === 0
      ? 0
      : Math.round((winsCount / matchesCount) * 100);
  };
  return (
    <Show
      when={
        friendsCount() !== null ||
        props.view.matchesCount !== null ||
        winRate() !== null
      }
    >
      <StackHorizontal wrap gap="lg" align="center">
        <Show when={friendsCount() !== null}>
          <Pressable onPress={() => props.onSelectTab?.('friends')}>
            <StackHorizontal gap="xs" align="center">
              <P variant="label">{String(friendsCount() ?? 0)}</P>
              <P variant="caption" tone="secondary">
                <Trans>Friends</Trans>
              </P>
            </StackHorizontal>
          </Pressable>
        </Show>
        <Show when={props.view.matchesCount !== null}>
          <Pressable onPress={() => props.onSelectTab?.('matches')}>
            <StackHorizontal gap="xs" align="center">
              <P variant="label">{String(props.view.matchesCount ?? 0)}</P>
              <P variant="caption" tone="secondary">
                <Trans>Matches</Trans>
              </P>
            </StackHorizontal>
          </Pressable>
        </Show>
        <Show when={winRate() !== null}>
          <Pressable onPress={() => props.onSelectTab?.('stats')}>
            <StackHorizontal gap="xs" align="center">
              <P variant="label">{`${String(winRate() ?? 0)}%`}</P>
              <P variant="caption" tone="secondary">
                <Trans>Win rate</Trans>
              </P>
            </StackHorizontal>
          </Pressable>
        </Show>
      </StackHorizontal>
    </Show>
  );
}

export function ProfileBioMetaView(props: {
  readonly view: UserProfileViewResult | null;
  readonly hideFriendsCount?: boolean | undefined;
  readonly onSelectTab?:
    | ((tab: 'friends' | 'matches' | 'stats') => void)
    | undefined;
}): JSX.Element {
  return (
    <Show when={props.view}>
      {(view) => (
        <StackVertical gap="sm">
          <Show when={view().displayName}>
            {(name) => <P variant="label">{name()}</P>}
          </Show>
          <Show when={view().bio}>
            {(bio) => <P variant="body">{bio()}</P>}
          </Show>
          <ProfileMetaBadges view={view()} />
          <Show
            when={
              view().favoriteGames.length > 0 || view().interests.length > 0
            }
          >
            <StackHorizontal wrap gap="xs">
              <For each={view().favoriteGames}>
                {(game) => <Chip label={game} />}
              </For>
              <For each={view().interests}>
                {(interest) => <Chip label={interest} />}
              </For>
            </StackHorizontal>
          </Show>
          <ProfileStatsBar
            view={view()}
            hideFriendsCount={props.hideFriendsCount}
            onSelectTab={props.onSelectTab}
          />
        </StackVertical>
      )}
    </Show>
  );
}
