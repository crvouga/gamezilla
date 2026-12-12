import { Handles } from '@libs/test-ids-shared-ts/handles';
import { deferredModule } from '@pkgs/async-root-client-ts/deferred-component';
import type { GameTileMotif } from '@pkgs/game-ui-client-ts/game-tile';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import { CurrentBadge, LiveBadge } from '@pkgs/ui-root-client-ts/badge';
import { NameText } from '@pkgs/ui-root-client-ts/name-text';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { dynamic, type JSX } from '@solidjs/web';
import { createEffect, createSignal, For, Match, Show, Switch } from 'solid-js';
import {
  DeferredSpaceCardActionsMenu,
  DeferredSpaceCardFacts,
  hasSpaceCardFacts,
  type SpaceCardQuickActions,
} from './space-card-details';
import { SpaceMarkView } from './space-mark';
import type { SpacePerson } from './space-person-view';
import { SpacePersonAvatar, SpacePersonName } from './space-person-view';

export type { SpaceCardQuickActions };

export type SpaceCardBadge = 'current' | 'live' | 'none';

export type SpaceCardData = {
  readonly spaceId: string;
  readonly title: string;
  readonly host: SpacePerson | null;
  readonly hostUsername: string | null;
  readonly badge: SpaceCardBadge;
  readonly active: boolean;
  readonly hostedByViewer: boolean;
  readonly viewerId?: string | undefined;
  readonly hostHere: boolean;
  readonly guests: readonly SpacePerson[];
  readonly gameTitle?: string | null | undefined;
  readonly gameMotif?: string | null | undefined;
  readonly startedAt?: string | null | undefined;
  readonly canStop?: boolean | undefined;
  readonly canLeave?: boolean | undefined;
  readonly canRename?: boolean | undefined;
};

const GUEST_AVATAR_SIZE = 'xs';
const GUEST_AVATAR_MAX_VISIBLE = 6;
const GUEST_NAMES_SHOWN = 3;

/**
 * "Current" when this device has the space open, otherwise "Live": one tag
 * shape, two tones.
 */
export function SpaceBadgeView(props: {
  readonly badge: SpaceCardBadge;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.badge === 'current'}>
        <CurrentBadge />
      </Match>
      <Match when={props.badge === 'live'}>
        <LiveBadge />
      </Match>
    </Switch>
  );
}

/** The space's mark, title and host name, with the space's status tag. */
export function SpaceSummaryView(props: {
  readonly space: SpaceCardData;
}): JSX.Element {
  return (
    <StackHorizontal justify="between" gap="sm">
      <StackHorizontal grow align="center" gap="sm">
        <SpaceMarkView
          spaceId={props.space.spaceId}
          title={props.space.title}
          size="lg"
        />
        <StackVertical grow>
          <Text variant="bodyBold" lines={1}>
            {props.space.title}
          </Text>
          <SpacePersonName
            person={props.space.host}
            variant="caption"
            lines={1}
          />
        </StackVertical>
      </StackHorizontal>
      <SpaceBadgeView badge={props.space.badge} />
    </StackHorizontal>
  );
}

function SpaceGuestNames(props: {
  readonly guests: readonly SpacePerson[];
  readonly shown?: number | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const shown = (): number => props.shown ?? GUEST_NAMES_SHOWN;
  const named = (): readonly SpacePerson[] => props.guests.slice(0, shown());
  const more = (): number => Math.max(0, props.guests.length - shown());
  return (
    <StackHorizontal align="center" gap="xs">
      <StackVertical shrink>
        <P variant="caption" lines={1}>
          <For keyed={false} each={named()}>
            {(guest, index) => (
              <>
                {index > 0 ? ', ' : null}
                <SpacePersonName person={guest()} variant="caption" />
              </>
            )}
          </For>
        </P>
      </StackVertical>
      <Show when={more() > 0}>
        <StackVertical>
          <P variant="caption">{t`+${more()} more`}</P>
        </StackVertical>
      </Show>
    </StackHorizontal>
  );
}

/**
 * Count line, avatar stack and the first guests' names for a space's
 * guests. Renders nothing when the space has no guests — no placeholder, no
 * spacer.
 */
export function SpaceGuestsView(props: {
  readonly guests: readonly SpacePerson[];
}): JSX.Element {
  const { t } = useLingui();
  const count = (): string => {
    const n = props.guests.length;
    return n === 1 ? t`1 guest` : t`${n} guests`;
  };
  return (
    <Show when={props.guests.length > 0}>
      <StackVertical gap="sm">
        <P variant="caption">{count()}</P>
        <AvatarGroup
          size={GUEST_AVATAR_SIZE}
          maxVisible={GUEST_AVATAR_MAX_VISIBLE}
          ringColor="surface"
        >
          <For keyed={false} each={props.guests}>
            {(guest) => (
              <SpacePersonAvatar person={guest()} size={GUEST_AVATAR_SIZE} />
            )}
          </For>
        </AvatarGroup>
        <SpaceGuestNames guests={props.guests} />
      </StackVertical>
    </Show>
  );
}

export type SpaceCardAction = 'open' | 'join';

export function spaceCardAction(space: SpaceCardData): SpaceCardAction {
  return space.active || space.hostedByViewer ? 'open' : 'join';
}

export function spaceCardOthers(space: SpaceCardData): readonly SpacePerson[] {
  return space.viewerId === undefined
    ? space.guests
    : space.guests.filter((guest) => guest.id !== space.viewerId);
}

/**
 * Who hosts the space: "Hosted by you", or the host's name. `oneLine` is
 * for a one-line clamp: the name is plain words, so the line ends in an
 * ellipsis instead of breaking at the name's `_`, `.` or `-`.
 */
export function SpaceHostPhrase(props: {
  readonly space: SpaceCardData;
  readonly oneLine?: boolean | undefined;
}): JSX.Element {
  return (
    <Show
      when={!props.space.hostedByViewer}
      fallback={<Trans>Hosted by you</Trans>}
    >
      <Show when={props.space.host} keyed>
        {(host) => {
          const hostName =
            props.oneLine === true ? host.name : <NameText name={host.name} />;
          return (
            <Show
              when={host.name.trim() !== ''}
              fallback={<Trans>Hosted by a guest</Trans>}
            >
              <Trans>Hosted by {hostName}</Trans>
            </Show>
          );
        }}
      </Show>
    </Show>
  );
}

export function spaceCardKnowsWhoIsHere(space: SpaceCardData): boolean {
  return space.hostHere || spaceCardOthers(space).length > 0;
}

/**
 * Who else is in the space, in words that never break mid-list: "No one
 * else here", one or two names, or the first name and how many others
 * ("avery and 6 others"). A long name ends the line in an ellipsis; the
 * count is part of the sentence, never a separate "+5 more".
 */
export function SpaceGuestsPhrase(props: {
  readonly guests: readonly SpacePerson[];
}): JSX.Element {
  const { t } = useLingui();
  const nameOf = (person: SpacePerson | undefined): string =>
    person === undefined || person.name.trim() === '' ? t`Guest` : person.name;
  const others = (): number => Math.max(0, props.guests.length - 1);
  return (
    <Switch fallback={<Trans>No one else here</Trans>}>
      <Match when={props.guests.length === 1}>{nameOf(props.guests[0])}</Match>
      <Match when={props.guests.length === 2}>
        <Trans>
          {nameOf(props.guests[0])} and {nameOf(props.guests[1])}
        </Trans>
      </Match>
      <Match when={props.guests.length > 2}>
        <Trans>
          {nameOf(props.guests[0])} and {others()} others
        </Trans>
      </Match>
    </Switch>
  );
}

const ROW_GUEST_FACE_SIZE = 'xs';
const ROW_GUEST_FACES_SHOWN = 3;

function SpaceCardGuests(props: {
  readonly space: SpaceCardData;
}): JSX.Element {
  const others = (): readonly SpacePerson[] => spaceCardOthers(props.space);
  return (
    <Switch>
      <Match when={others().length > 0}>
        <AvatarGroup
          size={ROW_GUEST_FACE_SIZE}
          maxVisible={ROW_GUEST_FACES_SHOWN}
          ringColor="surface"
        >
          <For keyed={false} each={others()}>
            {(guest) => (
              <SpacePersonAvatar person={guest()} size={ROW_GUEST_FACE_SIZE} />
            )}
          </For>
        </AvatarGroup>
      </Match>
      <Match when={props.space.hostHere}>
        <P variant="caption" lines={1}>
          <Trans>No one else here</Trans>
        </P>
      </Match>
    </Switch>
  );
}

function SpaceCardMetaLine(props: {
  readonly space: SpaceCardData;
}): JSX.Element {
  return (
    <StackHorizontal wrap align="center" justify="between" gap="xs">
      <StackVertical shrink>
        <P variant="caption" lines={1}>
          <SpaceHostPhrase space={props.space} oneLine />
        </P>
      </StackVertical>
      <SpaceCardGuests space={props.space} />
    </StackHorizontal>
  );
}

const gamePictures = deferredModule(
  () => import('@pkgs/game-ui-client-ts/game-tile')
);

const SPACE_MARK_SIZE = { md: 'md', lg: 'xl', xl: '2xl' } as const;

function useGamePicture(motif: () => string | null | undefined) {
  const [pictures, setPictures] = createSignal(gamePictures.peek());
  createEffect(motif, (wanted) => {
    if (wanted == null || gamePictures.peek() !== undefined) return;
    void gamePictures.load().then(
      (module) => setPictures(module),
      () => undefined
    );
  });
  return {
    motif: (): GameTileMotif | undefined =>
      pictures()?.GAME_TILE_MOTIFS.find((each) => each === motif()),
    Tile: dynamic(() => pictures()?.GameTile),
  };
}

/**
 * What stands for the space in a list: the picture of the game being
 * played in it, or the space's own mark while it is playing none or its
 * picture has not arrived.
 */
export function SpaceCardMark(props: {
  readonly space: SpaceCardData;
  readonly size: 'md' | 'lg' | 'xl';
}): JSX.Element {
  const picture = useGamePicture(() => props.space.gameMotif);
  return (
    <Show
      when={picture.motif()}
      fallback={
        <SpaceMarkView
          spaceId={props.space.spaceId}
          title={props.space.title}
          size={SPACE_MARK_SIZE[props.size]}
        />
      }
    >
      {(known) => <picture.Tile motif={known()} size={props.size} />}
    </Show>
  );
}

/**
 * The card's trailing word for what a press does: it names the card's one
 * action. The whole card is the control, so this is a label,
 * not a second button.
 */
export function SpaceCardActionLabel(props: {
  readonly action: SpaceCardAction;
}): JSX.Element {
  return (
    <Text variant="rowTitle" tone="tint">
      <Show when={props.action === 'open'} fallback={<Trans>Join</Trans>}>
        <Trans>Open</Trans>
      </Show>
    </Text>
  );
}

export function useSpaceCardLabel(space: () => SpaceCardData): () => string {
  const { t } = useLingui();
  return () => {
    const action = spaceCardAction(space());
    if (action === 'open') return t`Open space ${space().title}`;
    return t`Join space ${space().title}`;
  };
}

export function spaceCardTestId(space: SpaceCardData): string | undefined {
  const host = space.hostUsername;
  return host !== null ? Handles.spaceCard(host) : undefined;
}

/**
 * One row in the lobby panel, in one anatomy for every space: the game
 * being played (or the space's own mark); the name, with what pressing it does at the end of the name's line,
 * over who hosts it and who else is in it. The action is Open for a space
 * the viewer already belongs to (their own, or the one they are in), Join
 * for someone else's. Every space listed is live, so the row names the next
 * step instead of tagging it "Live".
 * Pressing anywhere on the row does that.
 */
export function SpaceCardView(props: {
  readonly space: SpaceCardData;
  readonly onOpen: () => void;
  readonly actions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  const label = useSpaceCardLabel(() => props.space);
  const testId = (): string | undefined => spaceCardTestId(props.space);
  return (
    <StackHorizontal align="center" width="full">
      <Pressable
        grow
        width="full"
        testId={testId()}
        onPress={() => props.onOpen()}
        aria-label={label()}
      >
        <StackHorizontal
          padding="lg"
          gap="md"
          align="center"
          testId={Handles.spaceLobbyCard(props.space.spaceId)}
        >
          <SpaceCardMark space={props.space} size="md" />
          <StackVertical grow shrink gap="xs">
            <StackHorizontal align="center" justify="between" gap="sm">
              <StackVertical shrink>
                <Text variant="rowTitle" lines={2}>
                  {props.space.title}
                </Text>
              </StackVertical>
              <StackHorizontal>
                <SpaceCardActionLabel action={spaceCardAction(props.space)} />
              </StackHorizontal>
            </StackHorizontal>
            <SpaceCardMetaLine space={props.space} />
            <Show when={hasSpaceCardFacts(props.space)}>
              <DeferredSpaceCardFacts space={props.space} />
            </Show>
          </StackVertical>
        </StackHorizontal>
      </Pressable>
      <Show when={props.actions !== undefined}>
        <DeferredSpaceCardActionsMenu
          space={props.space}
          actions={props.actions}
        />
      </Show>
    </StackHorizontal>
  );
}
