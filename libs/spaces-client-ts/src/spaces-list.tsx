import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { SpaceCardTileView } from './space-card-tile-view';
import type { SpaceCardData, SpaceCardQuickActions } from './space-card-view';
import { SpaceCardView } from './space-card-view';

export function SpacesCardGrid(props: {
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

export function SpacesList(props: {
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
