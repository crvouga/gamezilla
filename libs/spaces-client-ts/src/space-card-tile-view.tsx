import { Handles } from '@libs/test-ids-shared-ts/handles';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import {
  DeferredSpaceCardActionsBar,
  DeferredSpaceCardFacts,
  hasSpaceCardFacts,
  type SpaceCardQuickActions,
} from './space-card-details';
import {
  SpaceCardActionLabel,
  type SpaceCardData,
  SpaceGuestsPhrase,
  SpaceHostPhrase,
  spaceCardAction,
  spaceCardKnowsWhoIsHere,
  spaceCardOthers,
  spaceCardTestId,
  useSpaceCardLabel,
} from './space-card-view';
import { SpaceMarkView } from './space-mark';
import { SpacePersonAvatar } from './space-person-view';

const HOST_FACE_SIZE = 'xs';
const GUEST_AVATAR_SIZE = 'xs';
const GUEST_AVATAR_MAX_VISIBLE = 5;

function SpaceTileGuests(props: {
  readonly space: SpaceCardData;
}): JSX.Element {
  return (
    <Show when={spaceCardKnowsWhoIsHere(props.space)}>
      <StackHorizontal align="center" gap="sm">
        <Show when={spaceCardOthers(props.space).length > 0}>
          <AvatarGroup
            size={GUEST_AVATAR_SIZE}
            maxVisible={GUEST_AVATAR_MAX_VISIBLE}
            ringColor="surface"
          >
            <For keyed={false} each={spaceCardOthers(props.space)}>
              {(guest) => (
                <SpacePersonAvatar person={guest()} size={GUEST_AVATAR_SIZE} />
              )}
            </For>
          </AvatarGroup>
        </Show>
        <StackVertical grow shrink>
          <P variant="caption" lines={2}>
            <SpaceGuestsPhrase guests={spaceCardOthers(props.space)} />
          </P>
        </StackVertical>
      </StackHorizontal>
    </Show>
  );
}

function SpaceTileHost(props: { readonly space: SpaceCardData }): JSX.Element {
  return (
    <StackHorizontal align="center" gap="xs">
      <Show when={!props.space.hostedByViewer && props.space.host} keyed>
        {(host) => <SpacePersonAvatar person={host} size={HOST_FACE_SIZE} />}
      </Show>
      <StackVertical shrink>
        <P variant="caption" lines={1}>
          <SpaceHostPhrase space={props.space} oneLine />
        </P>
      </StackVertical>
    </StackHorizontal>
  );
}

/**
 * A space as a desktop card in the lobby's grid: the row's anatomy (the
 * space's mark, name with what pressing it does, who hosts it) with room
 * for the faces of who else is in it. The whole card is the control. Cards
 * in a row share one height: each header sits at the card's top edge and
 * the guests line at its bottom, so a long name in one card never shifts
 * its neighbours' headers or footers.
 */
export function SpaceCardTileView(props: {
  readonly space: SpaceCardData;
  readonly onOpen: () => void;
  readonly actions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  const label = useSpaceCardLabel(() => props.space);
  return (
    <Surface kind="panel" grow>
      <StackVertical grow>
        <Pressable
          grow
          shape="card"
          testId={spaceCardTestId(props.space)}
          onPress={() => props.onOpen()}
          aria-label={label()}
        >
          <StackVertical
            grow
            padding="lg"
            gap="md"
            justify="between"
            testId={Handles.spaceLobbyCard(props.space.spaceId)}
          >
            <StackHorizontal gap="md" align="start">
              <SpaceMarkView
                spaceId={props.space.spaceId}
                title={props.space.title}
                size="lg"
              />
              <StackVertical grow shrink gap="xs">
                <Text variant="rowTitle" lines={2}>
                  {props.space.title}
                </Text>
                <SpaceTileHost space={props.space} />
              </StackVertical>
              <SpaceCardActionLabel action={spaceCardAction(props.space)} />
            </StackHorizontal>
            <Show when={hasSpaceCardFacts(props.space)}>
              <DeferredSpaceCardFacts space={props.space} size="md" />
            </Show>
            <SpaceTileGuests space={props.space} />
          </StackVertical>
        </Pressable>
        <Show when={props.actions !== undefined}>
          <DeferredSpaceCardActionsBar
            space={props.space}
            actions={props.actions}
          />
        </Show>
      </StackVertical>
    </Surface>
  );
}
