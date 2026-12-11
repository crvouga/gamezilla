import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { openSpaceDetail } from './space-routes';
import { useFriendLiveSpace } from './use-friend-live-space';
import { useLiveSpaceTitles } from './use-live-space-titles';
import { useIsSpaceOpenLocally } from './use-open-space-session-ids';

const STATUS_DOT_SIZE = 'sm';

export type FriendLiveSpaceSummary = {
  readonly hosting: boolean;
  /** The space's own name, when it has one (not the "<host>'s space" default). */
  readonly title?: string | null | undefined;
};

function FriendLiveSpaceWhat(props: FriendLiveSpaceSummary): JSX.Element {
  const { t } = useLingui();
  return (
    <Show
      when={props.title}
      fallback={
        <Show when={props.hosting} fallback={<Trans>In a space</Trans>}>
          <Trans>Hosting a space</Trans>
        </Show>
      }
    >
      {(title) => (
        <Show when={props.hosting} fallback={t`In ${title()}`}>
          {t`Hosting ${title()}`}
        </Show>
      )}
    </Show>
  );
}

/**
 * What a friend is doing in a live space, under their name: the room by its
 * name when it has one ("Hosting Friday game night"), with the online dot
 * (words and color together).
 */
export function FriendLiveSpaceStatusView(
  props: FriendLiveSpaceSummary
): JSX.Element {
  return (
    <StackHorizontal align="center" gap="xs">
      <StatusDot status="online" size={STATUS_DOT_SIZE} />
      <P variant="caption" lines={1}>
        <FriendLiveSpaceWhat {...props} />
      </P>
    </StackHorizontal>
  );
}

export type FriendLiveSpaceAction = 'join' | 'open';

/**
 * The way into a friend's live space at the row's end: "Join", or "Open"
 * when this device already has it open, the lobby's words for the same
 * two actions. A small outlined pill, like every
 * row's one control.
 */
export function FriendLiveSpaceJoinView(props: {
  readonly action: FriendLiveSpaceAction;
  readonly onPress: () => void;
  /**
   * The friend's account id, for the control's handle: set on the friends
   * list, the one place a driver looks for it.
   */
  readonly hostAccountId?: string | undefined;
  /** The friend's own page: the solid button its actions lead with. */
  readonly prominent?: boolean | undefined;
}): JSX.Element {
  return (
    <Button
      title={
        <Show when={props.action === 'open'} fallback={<Trans>Join</Trans>}>
          <Trans>Open</Trans>
        </Show>
      }
      intent={props.prominent === true ? 'primary' : 'neutral'}
      variant={props.prominent === true ? 'solid' : 'outline'}
      size={props.prominent === true ? 'md' : 'sm'}
      flex={props.prominent === true ? 1 : undefined}
      onClick={() => props.onPress()}
      dataSet={
        props.hostAccountId === undefined
          ? undefined
          : { testid: Handles.friendLiveSpace(props.hostAccountId) }
      }
    />
  );
}

/** A friend's live-space status, while they are in a live space. */
export function FriendLiveSpaceStatus(props: {
  readonly hostAccountId: string;
}): JSX.Element {
  const friend = useFriendLiveSpace(() => props.hostAccountId);
  return (
    <Show when={friend.live()?.spaceId} keyed>
      {(spaceId) => (
        <FriendLiveSpaceStatusFor
          spaceId={spaceId}
          hosting={friend.live()?.hosting ?? false}
        />
      )}
    </Show>
  );
}

function FriendLiveSpaceStatusFor(props: {
  readonly spaceId: string;
  readonly hosting: boolean;
}): JSX.Element {
  const live = useLiveSpaceTitles();
  return (
    <Show
      when={!live.isLoading()}
      fallback={<AbsentWhilePending reason="unknown-until-arrival" />}
    >
      <FriendLiveSpaceStatusView
        hosting={props.hosting}
        title={live.titles().get(props.spaceId) ?? null}
      />
    </Show>
  );
}

function FriendLiveSpaceJoinFor(props: {
  readonly spaceId: string;
  readonly hostAccountId: string;
  readonly prominent: boolean | undefined;
}): JSX.Element {
  const router = useRouter();
  const isOpen = useIsSpaceOpenLocally(() => props.spaceId);
  return (
    <FriendLiveSpaceJoinView
      action={isOpen() ? 'open' : 'join'}
      onPress={() => openSpaceDetail(router, props.spaceId)}
      hostAccountId={props.hostAccountId}
      prominent={props.prominent}
    />
  );
}

/**
 * Join (or Open) a friend's live space, while they are in one; otherwise
 * the `fallback`, such as the row's chevron.
 */
export function FriendLiveSpaceJoin(props: {
  readonly hostAccountId: string;
  readonly fallback?: JSX.Element;
  /** See {@link FriendLiveSpaceJoinView}. */
  readonly prominent?: boolean | undefined;
}): JSX.Element {
  const friend = useFriendLiveSpace(() => props.hostAccountId);
  return (
    <Show
      when={!friend.isLoading()}
      fallback={<AbsentWhilePending reason="unknown-until-arrival" />}
    >
      <Show when={friend.live()?.spaceId} keyed fallback={props.fallback}>
        {(spaceId) => (
          <FriendLiveSpaceJoinFor
            spaceId={spaceId}
            hostAccountId={props.hostAccountId}
            prominent={props.prominent}
          />
        )}
      </Show>
    </Show>
  );
}
