import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import { CurrentBadge, LiveBadge } from '@pkgs/ui-root-client-ts/badge';
import { ChevronRightIcon } from '@pkgs/ui-root-client-ts/icons';
import { NameText } from '@pkgs/ui-root-client-ts/name-text';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import { SpaceMarkView } from './space-mark';
import type { SpacePerson } from './space-person-view';
import { SpacePersonAvatar, SpacePersonName } from './space-person-view';

/** The status tag on a space: open on this device, live, or none (ended). */
export type SpaceCardBadge = 'current' | 'live' | 'none';

/** What a space card shows about one space. */
export type SpaceCardData = {
  readonly spaceId: string;
  /** Custom title, or the localized "<host>'s space" fallback. */
  readonly title: string;
  readonly host: SpacePerson | null;
  /** The host's stored username, for the card's test handle. */
  readonly hostUsername: string | null;
  readonly badge: SpaceCardBadge;
  /** The viewer is in this space, so opening it returns to it. */
  readonly active: boolean;
  /** The viewer hosts this space, so the lobby lists it under their own. */
  readonly hostedByViewer: boolean;
  /** The viewer's own id: among the guests they read as "You". */
  readonly viewerId?: string | undefined;
  /**
   * The space counts its host as there, as far as this device can tell.
   * False while the host is away, and while this device is not in touch
   * with the space and so cannot say who is in it.
   */
  readonly hostHere: boolean;
  /**
   * Everyone the space counts as there right now besides its host: the
   * people its People list shows, never everyone who ever joined.
   */
  readonly guests: readonly SpacePerson[];
};

const GUEST_AVATAR_SIZE = 24;
const GUEST_AVATAR_MAX_VISIBLE = 6;
/** Names spelled out under the faces; the rest are counted. */
const GUEST_NAMES_SHOWN = 3;
const ACTION_ICON_SIZE = 16;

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

/**
 * The first few guests by name on one line, then how many more: a long name
 * ends in an ellipsis, and the count always shows after it.
 */
function SpaceGuestNames(props: {
  readonly guests: readonly SpacePerson[];
  /** Names spelled out before the count. Default three. */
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

/** What pressing a lobby card does: go back in, open your own, or join. */
export type SpaceCardAction = 'open' | 'join';

/**
 * "Open" for a space the viewer already belongs to (their own, or the one
 * they are in), "Join" for someone else's: one word per action, the same
 * words a friend's row and the profile use.
 */
export function spaceCardAction(space: SpaceCardData): SpaceCardAction {
  return space.active || space.hostedByViewer ? 'open' : 'join';
}

/**
 * The guests a card names and counts: everyone in the space but the
 * viewer, as Join counts them, so a card never lists the person reading it.
 */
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
      {/* A one-line clamp ends a long name in an ellipsis; where the line
          may wrap, the name breaks after its `_`, `.` or `-` first. */}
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

/**
 * A card can say who is in its space once it shows someone, or knows the
 * host is there with nobody else. Otherwise it says nothing: a device not
 * in touch with a space never claims the space is empty.
 */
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
  // Plain words, so the line's clamp ends a long name in an ellipsis
  // instead of breaking it across lines.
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

/** The row's guest faces: small, a few at most, then a count. */
const ROW_GUEST_FACE_SIZE = 20;
const ROW_GUEST_FACES_SHOWN = 3;

/**
 * Who is in the space, compactly, at the end of the card's second line:
 * their faces (a few, then "+N"), or "No one else here" when the host is
 * there alone. Nothing when the card cannot say who is there.
 */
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

/**
 * The card's second line: who hosts it, then, at the line's end, who else
 * is in it as a few faces ("Hosted by jordan_plays … [faces +2]"). Host and
 * guests are separate pieces, so a long host name ends in its own ellipsis
 * and the guests never vanish into one ("robin_42 and …").
 */
function SpaceCardMetaLine(props: {
  readonly space: SpaceCardData;
}): JSX.Element {
  return (
    <StackHorizontal align="center" justify="between" gap="sm">
      <StackVertical shrink>
        {/* Up to two lines: a long host name stays readable on a phone. */}
        <P variant="caption" lines={2}>
          <SpaceHostPhrase space={props.space} />
        </P>
      </StackVertical>
      <SpaceCardGuests space={props.space} />
    </StackHorizontal>
  );
}

/**
 * The card's trailing word for what a press does, with a chevron: it names
 * the card's one action. The whole card is the control, so this is a label,
 * not a second button.
 */
export function SpaceCardActionLabel(props: {
  readonly action: SpaceCardAction;
}): JSX.Element {
  return (
    <StackHorizontal align="center" gap="xs">
      {/* Medium, like the title: the verb never outweighs the space it opens. */}
      <Text variant="rowTitle" tone="tint">
        <Show when={props.action === 'open'} fallback={<Trans>Join</Trans>}>
          <Trans>Open</Trans>
        </Show>
      </Text>
      <ChevronRightIcon size={ACTION_ICON_SIZE} color="tint" />
    </StackHorizontal>
  );
}

/** What pressing a space's card says it does, for assistive tech. */
export function useSpaceCardLabel(space: () => SpaceCardData): () => string {
  const { t } = useLingui();
  return () => {
    const action = spaceCardAction(space());
    if (action === 'open') return t`Open space ${space().title}`;
    return t`Join space ${space().title}`;
  };
}

/** The card's handle: by its host's username, once that is known. */
export function spaceCardTestId(space: SpaceCardData): string | undefined {
  const host = space.hostUsername;
  return host !== null ? Handles.spaceCard(host) : undefined;
}

/**
 * One row in the lobby panel, in one anatomy for every space: the space's
 * own mark; the name, with what pressing it does at the end of the name's line,
 * over who hosts it and who else is in it. The action is Open for a space
 * the viewer already belongs to (their own, or the one they are in), Join
 * for someone else's. Every space listed is live, so the row names the next
 * step instead of tagging it "Live".
 * Pressing anywhere on the row does that.
 */
export function SpaceCardView(props: {
  readonly space: SpaceCardData;
  readonly onOpen: () => void;
}): JSX.Element {
  const label = useSpaceCardLabel(() => props.space);
  const testId = (): string | undefined => spaceCardTestId(props.space);
  return (
    <Pressable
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
        <SpaceMarkView
          spaceId={props.space.spaceId}
          title={props.space.title}
        />
        <StackVertical grow shrink gap="xs">
          {/* The action shares the title's line, so the line under it can
              run the card's full width and still name who is in it. */}
          <StackHorizontal align="center" justify="between" gap="sm">
            <StackVertical shrink>
              {/* The list-row title: medium, as in every panel of rows. */}
              {/* Two lines: the space's name is what a person looks for. */}
              <Text variant="rowTitle" lines={2}>
                {props.space.title}
              </Text>
            </StackVertical>
            <SpaceCardActionLabel action={spaceCardAction(props.space)} />
          </StackHorizontal>
          <SpaceCardMetaLine space={props.space} />
        </StackVertical>
      </StackHorizontal>
    </Pressable>
  );
}
