import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Plural, Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Collapsible } from '@pkgs/ui-root-client-ts/collapsible';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';

import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { ScreenBodyScrollView } from '@pkgs/ui-root-client-ts/screen-body-scroll-view';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { SpaceCardTileView } from './space-card-tile-view';
import type { SpaceCardData, SpaceCardQuickActions } from './space-card-view';
import { SpaceCardView } from './space-card-view';

export type SpacesLobbyStatus = 'loading' | 'ready';

export type SpacesLobbyViewProps = {
  /** `ready` only once the hosted count and the list have both answered. */
  readonly status: SpacesLobbyStatus;
  /** Live spaces the viewer hosts; labels their group "Hosting N spaces". */
  readonly hostedCount: number;
  /** Spaces to show, open-on-this-device first. */
  readonly spaces: readonly SpaceCardData[];
  /** Spaces the viewer hosted that have stopped; kept, never deleted. */
  readonly stoppedSpaces?: readonly SpaceCardData[] | undefined;
  /** Recommended spaces surfaced below the viewer's spaces. */
  readonly recommended?: JSX.Element | undefined;
  readonly onOpenSpace: (spaceId: string) => void;
  /** Quick actions shown on each space card (End, Leave, Rename, Copy link). */
  readonly cardActions?: SpaceCardQuickActions | undefined;
};

function SpacesEmptyState(): JSX.Element {
  return (
    <EmptyState
      icon={GamesArt}
      title={<Trans>No spaces yet</Trans>}
      body={
        <Trans>
          Start one with New space and invite friends to play. Spaces friends
          share with you show up here too.
        </Trans>
      }
    />
  );
}

function SpacesHostingCount(props: { readonly count: number }): JSX.Element {
  return (
    <Plural
      value={props.count}
      one="Hosting # space"
      other="Hosting # spaces"
    />
  );
}

function SpacesGroupHeading(props: {
  readonly title: JSX.Element;
  readonly testId?: string | undefined;
}): JSX.Element {
  return (
    <H2 size="subtitle" lines={1} testId={props.testId}>
      {props.title}
    </H2>
  );
}

function SpacesCardGrid(props: {
  readonly spaces: readonly SpaceCardData[];
  readonly onOpenSpace: (spaceId: string) => void;
  readonly cardActions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  return (
    <Grid columns={2} gap="md">
      <For keyed={false} each={props.spaces}>
        {(space) => (
          <SpaceCardTileView
            space={space()}
            onOpen={() => props.onOpenSpace(space().spaceId)}
            actions={props.cardActions}
          />
        )}
      </For>
    </Grid>
  );
}

function SpacesList(props: {
  readonly spaces: readonly SpaceCardData[];
  readonly onOpenSpace: (spaceId: string) => void;
  readonly cardActions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  const mode = useLayoutMode();
  return (
    <Show
      when={mode() === 'wide'}
      fallback={
        <MenuSection>
          <For keyed={false} each={props.spaces}>
            {(space) => (
              <SpaceCardView
                space={space()}
                onOpen={() => props.onOpenSpace(space().spaceId)}
                actions={props.cardActions}
              />
            )}
          </For>
        </MenuSection>
      }
    >
      <SpacesCardGrid
        spaces={props.spaces}
        onOpenSpace={props.onOpenSpace}
        cardActions={props.cardActions}
      />
    </Show>
  );
}

function SpacesGroup(props: {
  readonly title: JSX.Element;
  readonly titleTestId?: string | undefined;
  readonly spaces: readonly SpaceCardData[];
  readonly onOpenSpace: (spaceId: string) => void;
  readonly cardActions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  return (
    <StackVertical gap="sm">
      <SpacesGroupHeading title={props.title} testId={props.titleTestId} />
      <SpacesList
        spaces={props.spaces}
        onOpenSpace={props.onOpenSpace}
        cardActions={props.cardActions}
      />
    </StackVertical>
  );
}

function StoppedSpaces(props: {
  readonly spaces: readonly SpaceCardData[];
  readonly onOpenSpace: (spaceId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  const count = (): number => props.spaces.length;
  return (
    <Show when={count() > 0}>
      <Collapsible
        title={t`Stopped spaces (${count()})`}
        dataSet={{ testid: Handles.spacesStopped }}
      >
        <SpacesList spaces={props.spaces} onOpenSpace={props.onOpenSpace} />
      </Collapsible>
    </Show>
  );
}

function HostedSpaces(props: {
  readonly count: number;
  readonly spaces: readonly SpaceCardData[];
  readonly onOpenSpace: (spaceId: string) => void;
  readonly cardActions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  const title = (): JSX.Element =>
    props.count > 0 ? (
      <SpacesHostingCount count={props.count} />
    ) : (
      <Trans>Your spaces</Trans>
    );
  return (
    <Show
      when={props.spaces.length > 0}
      fallback={
        <Show when={props.count > 0}>
          <SpacesGroupHeading
            title={<SpacesHostingCount count={props.count} />}
            testId={Handles.spacesHostingCount}
          />
        </Show>
      }
    >
      <SpacesGroup
        title={title()}
        titleTestId={props.count > 0 ? Handles.spacesHostingCount : undefined}
        spaces={props.spaces}
        onOpenSpace={props.onOpenSpace}
        cardActions={props.cardActions}
      />
    </Show>
  );
}

function EmptyLobbyBody(props: {
  readonly hostedCount: number;
  readonly stopped: readonly SpaceCardData[];
  readonly onOpenSpace: (spaceId: string) => void;
  readonly recommended?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <>
      <HostedSpaces
        count={props.hostedCount}
        spaces={[]}
        onOpenSpace={props.onOpenSpace}
      />
      <SpacesEmptyState />
      <StoppedSpaces spaces={props.stopped} onOpenSpace={props.onOpenSpace} />
      {props.recommended}
    </>
  );
}

/**
 * The lobby body: the spaces the viewer hosts in their own group, then the
 * spaces shared with them (a friend's live space, one they were added to),
 * each group its own panel, then the viewer's stopped spaces in a section
 * that starts collapsed. It is loading until it has answered — never
 * "No spaces yet" before then, because an empty lobby is an answer, not a
 * guess.
 */
export function SpacesLobbyView(props: SpacesLobbyViewProps): JSX.Element {
  const hosted = createMemo(() =>
    props.spaces.filter((space) => space.hostedByViewer)
  );
  const shared = createMemo(() =>
    props.spaces.filter((space) => !space.hostedByViewer)
  );
  const stopped = (): readonly SpaceCardData[] => props.stoppedSpaces ?? [];
  return (
    <Show
      when={props.status === 'ready'}
      fallback={
        <StackVertical grow gap="md">
          <LoadingState caption={<Trans>Loading your spaces…</Trans>} />
        </StackVertical>
      }
    >
      <StackVertical grow gap="md" testId={Handles.spacesListReady}>
        <Show
          when={props.spaces.length > 0}
          fallback={
            <EmptyLobbyBody
              hostedCount={props.hostedCount}
              stopped={stopped()}
              onOpenSpace={props.onOpenSpace}
              recommended={props.recommended}
            />
          }
        >
          <ScreenBodyScrollView paddingBottom="xl">
            <StackVertical gap="xl">
              <HostedSpaces
                count={props.hostedCount}
                spaces={hosted()}
                onOpenSpace={props.onOpenSpace}
                cardActions={props.cardActions}
              />
              <Show when={shared().length > 0}>
                <SpacesGroup
                  title={<Trans>Shared with you</Trans>}
                  spaces={shared()}
                  onOpenSpace={props.onOpenSpace}
                  cardActions={props.cardActions}
                />
              </Show>
              <StoppedSpaces
                spaces={stopped()}
                onOpenSpace={props.onOpenSpace}
              />
              {props.recommended}
            </StackVertical>
          </ScreenBodyScrollView>
        </Show>
      </StackVertical>
    </Show>
  );
}
