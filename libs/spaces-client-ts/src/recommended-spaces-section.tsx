import {
  type RecommendedSpace,
  recommendedSpaces,
  type SpaceRecommendationReason,
} from '@libs/spaces-shared-ts/recommended-spaces-query';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { queryRegion } from '@pkgs/sync-engine-client-ts/query-region';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';

function SpaceReasonBadge(props: {
  readonly reason: SpaceRecommendationReason;
  readonly friendsCount: number;
}): JSX.Element {
  const { t } = useLingui();
  const label = () => {
    if (props.reason === 'friends_inside') {
      return props.friendsCount === 1
        ? t`1 friend inside`
        : t`${String(props.friendsCount)} friends inside`;
    }
    if (props.reason === 'hosted_by_friend') return t`Hosted by a friend`;
    if (props.reason === 'nearby_host') return t`Nearby`;
    if (props.reason === 'shared_games') return t`Shared favorite games`;
    return t`Active now`;
  };
  return <Badge label={label()} intent="info" size="sm" />;
}

function RecommendedSpaceCard(props: {
  readonly space: RecommendedSpace;
  readonly onJoin: () => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <Card>
      <StackHorizontal justify="between" align="center" gap="md">
        <StackVertical gap="xs">
          <P variant="label">{props.space.title}</P>
          <StackHorizontal wrap gap="xs" align="center">
            <Show when={props.space.hostUsername}>
              {(host) => (
                <P variant="caption" tone="secondary">
                  {t`Hosted by ${host()}`}
                </P>
              )}
            </Show>
            <Show when={props.space.hostLocationLabel}>
              {(loc) => <Badge label={loc()} intent="neutral" size="sm" />}
            </Show>
            <SpaceReasonBadge
              reason={props.space.reason}
              friendsCount={props.space.friendsInsideCount}
            />
          </StackHorizontal>
        </StackVertical>
        <Button
          title={t`Join`}
          size="sm"
          intent="primary"
          onClick={props.onJoin}
          dataSet={{ testid: `recommended-space-join-${props.space.spaceId}` }}
        />
      </StackHorizontal>
    </Card>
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
        <StackVertical gap="sm">
          <For each={props.spaces}>
            {(space) => (
              <RecommendedSpaceCard
                space={space}
                onJoin={() => props.onJoinSpace(space.spaceId)}
              />
            )}
          </For>
        </StackVertical>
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
