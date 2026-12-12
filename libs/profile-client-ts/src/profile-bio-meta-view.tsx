import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { placeText } from '@libs/moderation-shared-ts/display';
import type { UserProfileViewResult } from '@libs/profile-shared-ts/social-result-queries';
import type { PlayStyle } from '@libs/profile-shared-ts/social-types';
import { Plural, Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { CompassIcon, LockIcon } from '@pkgs/ui-root-client-ts/icons';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type ProfileStatTab = 'friends' | 'matches' | 'stats';

function PlayStyleBadge(props: { readonly playStyle: PlayStyle }): JSX.Element {
  const { t } = useLingui();
  const label = () => {
    if (props.playStyle === 'competitive') return t`Competitive`;
    if (props.playStyle === 'social') return t`Social`;
    if (props.playStyle === 'learner') return t`Learner`;
    return t`Casual`;
  };
  return <Badge label={label()} intent="brand" />;
}

function hasTags(view: UserProfileViewResult): boolean {
  return (
    view.isPrivateAccount ||
    view.locationLabel !== null ||
    view.distanceKm !== null ||
    view.playStyle !== null
  );
}

function ProfileTags(props: {
  readonly view: UserProfileViewResult;
}): JSX.Element {
  const { t } = useLingui();
  const moderation = useModeration();
  const location = () =>
    placeText(moderation(), props.view.locationLabel, props.view.userId);
  return (
    <StackHorizontal wrap gap="xs" align="center">
      <Show when={props.view.isPrivateAccount}>
        <Badge label={t`Private account`} intent="neutral" icon={LockIcon} />
      </Show>
      <Show when={location()}>
        {(loc) => <Badge label={loc()} intent="neutral" icon={CompassIcon} />}
      </Show>
      <Show when={props.view.distanceKm !== null}>
        <Badge
          label={t`${String(props.view.distanceKm ?? 0)} km away`}
          intent="info"
        />
      </Show>
      <Show when={props.view.playStyle}>
        {(playStyle) => <PlayStyleBadge playStyle={playStyle()} />}
      </Show>
    </StackHorizontal>
  );
}

function ProfileAbout(props: {
  readonly view: UserProfileViewResult;
}): JSX.Element {
  return (
    <Show when={hasTags(props.view) || props.view.mutualFriendsCount > 0}>
      <StackVertical gap="sm">
        <Show when={hasTags(props.view)}>
          <ProfileTags view={props.view} />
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
      </StackVertical>
    </Show>
  );
}

function StatTile(props: {
  readonly label: JSX.Element;
  readonly value: string;
  readonly onPress: () => void;
}): JSX.Element {
  return (
    <Pressable shape="card" onPress={props.onPress}>
      <Surface kind="panel" paddingX="md" paddingY="md" width="full">
        <P variant="caption" tone="secondary" lines={1}>
          {props.label}
        </P>
        <Text variant="stat" numeral>
          {props.value}
        </Text>
      </Surface>
    </Pressable>
  );
}

export const NO_MATCHES_YET = '—';

export function profileWinRate(view: UserProfileViewResult): string | null {
  const { matchesCount, winsCount } = view;
  if (matchesCount === null || winsCount === null) return null;
  if (matchesCount === 0) return NO_MATCHES_YET;
  return `${String(Math.round((winsCount / matchesCount) * 100))}%`;
}

function ProfileStatTiles(props: {
  readonly view: UserProfileViewResult;
  readonly hideFriendsCount?: boolean | undefined;
  readonly onSelectTab?: ((tab: ProfileStatTab) => void) | undefined;
}): JSX.Element {
  const friends = () =>
    props.hideFriendsCount === true ? null : props.view.friendsCount;
  const wins = () =>
    props.hideFriendsCount === true ? props.view.winsCount : null;
  const winRate = () => profileWinRate(props.view);
  return (
    <Show
      when={
        friends() !== null ||
        props.view.matchesCount !== null ||
        winRate() !== null
      }
    >
      <Grid columns={3} gap="sm">
        <Show when={friends() !== null}>
          <StatTile
            label={<Trans>Friends</Trans>}
            value={String(friends() ?? 0)}
            onPress={() => props.onSelectTab?.('friends')}
          />
        </Show>
        <Show when={props.view.matchesCount !== null}>
          <StatTile
            label={<Trans>Matches</Trans>}
            value={String(props.view.matchesCount ?? 0)}
            onPress={() => props.onSelectTab?.('matches')}
          />
        </Show>
        <Show when={wins() !== null}>
          <StatTile
            label={<Trans>Wins</Trans>}
            value={String(wins() ?? 0)}
            onPress={() => props.onSelectTab?.('stats')}
          />
        </Show>
        <Show when={winRate() !== null}>
          <StatTile
            label={<Trans>Win rate</Trans>}
            value={winRate() ?? NO_MATCHES_YET}
            onPress={() => props.onSelectTab?.('stats')}
          />
        </Show>
      </Grid>
    </Show>
  );
}

/**
 * What a person shares about themselves (place and play style), then their
 * numbers as tiles that open the tab each counts.
 */
export function ProfileBioMetaView(props: {
  readonly view: UserProfileViewResult | null;
  readonly hideFriendsCount?: boolean | undefined;
  readonly onSelectTab?: ((tab: ProfileStatTab) => void) | undefined;
}): JSX.Element {
  return (
    <Show when={props.view}>
      {(view) => (
        <StackVertical gap="lg">
          <ProfileAbout view={view()} />
          <ProfileStatTiles
            view={view()}
            hideFriendsCount={props.hideFriendsCount}
            onSelectTab={props.onSelectTab}
          />
        </StackVertical>
      )}
    </Show>
  );
}
