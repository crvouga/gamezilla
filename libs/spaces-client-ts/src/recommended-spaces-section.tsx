import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import {
  placeText,
  spaceTitleText,
  usernameText,
} from '@libs/moderation-shared-ts/display';
import {
  type RecommendedSpace,
  recommendedSpaces,
} from '@libs/spaces-shared-ts/recommended-spaces-query';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { queryRegion } from '@pkgs/sync-engine-client-ts/query-region';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { SpaceMarkView } from './space-mark';

function useRecommendationReason(space: () => RecommendedSpace): () => string {
  const { t } = useLingui();
  const moderation = useModeration();
  return () => {
    const { reason, friendsInsideCount, hostLocationLabel, hostId } = space();
    if (reason === 'friends_inside') {
      return friendsInsideCount === 1
        ? t`1 friend inside`
        : t`${String(friendsInsideCount)} friends inside`;
    }
    if (reason === 'hosted_by_friend') return t`Hosted by a friend`;
    if (reason === 'nearby_host')
      return placeText(moderation(), hostLocationLabel, hostId) ?? t`Nearby`;
    return t`Active now`;
  };
}

function RecommendedSpaceRow(props: {
  readonly space: RecommendedSpace;
  readonly onJoin: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const reason = useRecommendationReason(() => props.space);
  const moderation = useModeration();
  const title = (): string =>
    spaceTitleText(moderation(), props.space.title, props.space.spaceId) ??
    t`Space`;
  const caption = (): string => {
    const host = usernameText(
      moderation(),
      props.space.hostUsername,
      props.space.hostId
    );
    if (host === '') return reason();
    return props.space.reason === 'hosted_by_friend'
      ? t`Hosted by your friend ${host}`
      : t`${reason()} · ${host} hosts`;
  };
  return (
    <MenuRow
      leading={<SpaceMarkView spaceId={props.space.spaceId} title={title()} />}
      title={title()}
      caption={
        <Text variant="inherit" lines={1}>
          {caption()}
        </Text>
      }
      accessory={
        <Button
          title={t`Join`}
          aria-label={t`Join space ${title()}`}
          size="sm"
          intent="neutral"
          variant="outline"
          onClick={props.onJoin}
          dataSet={{ testid: `recommended-space-join-${props.space.spaceId}` }}
        />
      }
    />
  );
}

/**
 * Recommended spaces below the viewer's own, presentational: renders
 * nothing while there are none. `RecommendedSpacesSection` reads them.
 */
export function RecommendedSpacesView(props: {
  readonly spaces: readonly RecommendedSpace[];
  readonly onJoinSpace: (spaceId: string) => void;
}): JSX.Element {
  return (
    <Show when={props.spaces.length > 0}>
      <StackVertical gap="sm" testId="recommended-spaces-section">
        <H2 size="subtitle">
          <Trans>Recommended spaces</Trans>
        </H2>
        <MenuSection>
          <For each={props.spaces}>
            {(space) => (
              <RecommendedSpaceRow
                space={space}
                onJoin={() => props.onJoinSpace(space.spaceId)}
              />
            )}
          </For>
        </MenuSection>
      </StackVertical>
    </Show>
  );
}

export function RecommendedSpacesSection(props: {
  readonly onJoinSpace: (spaceId: string) => void;
}): JSX.Element {
  const query = createQuery(recommendedSpaces, () => ({ limit: 6 }));
  const region = createMemo(() => queryRegion(query(), (val) => val));
  const items = (): readonly RecommendedSpace[] => {
    const r = region();
    return r.kind === 'ready' ? r.values.spaces : [];
  };
  return (
    <RecommendedSpacesView spaces={items()} onJoinSpace={props.onJoinSpace} />
  );
}
