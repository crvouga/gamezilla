import type {
  MultiplayerGame,
  MultiplayerSide,
} from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerOwner } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import { frameSwatch } from '@libs/game-session-client-ts/game-frame-look';
import { AccountAutomationLabel } from '@libs/profile-client-ts/account-automation-label';
import { UserProfileAvatar } from '@libs/profile-client-ts/user-profile-avatar';
import { UserUsername } from '@libs/profile-client-ts/user-username';
import { t } from '@lingui/core/macro';
import {
  GAME_PLAYER_CHIP_AVATAR_SIZE,
  GamePlayerChip,
} from '@pkgs/game-ui-client-ts/game-player-rail';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useGameSideLabel } from '@pkgs/turn-game-client-ts/use-game-side-label';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { SwapText, Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { MultiplayerClock } from './multiplayer-clocks';

export type MultiplayerViewer = {
  readonly myId: string;
  readonly participant: boolean;
  readonly opponentName: string;
  readonly opponentRating: string;
};

function SeatRatingDiff(props: {
  readonly diff: number | null | undefined;
  readonly side: MultiplayerSide;
}): JSX.Element {
  const delta = () => props.diff ?? 0;
  const tone = () =>
    delta() > 0 ? 'success' : delta() < 0 ? 'destructive' : 'secondary';
  const formatted = () =>
    delta() > 0 ? `+${String(delta())}` : String(delta());
  return (
    <Show when={props.diff !== null && props.diff !== undefined}>
      {' '}
      <Text
        variant="inherit"
        tone={tone()}
        numeral
        testId={`multiplayer-seat-${props.side}-rating-diff`}
      >
        {formatted()}
      </Text>
    </Show>
  );
}

function SeatName(props: {
  readonly game: MultiplayerGame;
  readonly side: MultiplayerSide;
  readonly profileId: string;
  readonly own: boolean;
  readonly viewer: MultiplayerViewer;
  readonly multiple?: boolean;
}): JSX.Element {
  const rating = () => props.game[`${props.side}_rating`] ?? '';
  const diff = () =>
    props.game.outcome === 'ongoing'
      ? null
      : props.game[`${props.side}_rating_diff`];
  return (
    <>
      <Show
        when={!props.own && !props.multiple}
        fallback={
          <>
            <UserUsername profileId={props.profileId} withAt={false} />
            <Show when={rating()}>
              {(value) => (
                <>
                  {' '}
                  <Text
                    variant="inherit"
                    tone="secondary"
                    numeral
                    testId={`multiplayer-seat-${props.side}-rating`}
                  >
                    ({value()})
                  </Text>
                </>
              )}
            </Show>
          </>
        }
      >
        <Text variant="inherit" testId="multiplayer-opponent">
<<<<<<< HEAD
          {`${props.viewer.opponentName} (${props.viewer.opponentRating})`}
||||||| c1a1077ba9
          {props.viewer.opponentName} ({props.viewer.opponentRating})
=======
          <SwapText>
            {`${props.viewer.opponentName} (${props.viewer.opponentRating})`}
          </SwapText>
>>>>>>> origin/t3/enforce-layout-shift
        </Text>
      </Show>
      <SeatRatingDiff diff={diff()} side={props.side} />
    </>
  );
}

function OwnMark(props: {
  readonly position: string;
  readonly side: MultiplayerSide;
}): JSX.Element {
  const gameSideLabel = useGameSideLabel();
  return (
    <Badge
      intent="brand"
      size="sm"
      tone="solid"
      label={
        <Text variant="inherit" testId="multiplayer-colour">
          <Trans>You</Trans>
          <VisuallyHidden>
            {' '}
            <Trans>play {gameSideLabel(props.position, props.side)}</Trans>
          </VisuallyHidden>
        </Text>
      }
    />
  );
}

type SeatProps = {
  readonly game: MultiplayerGame;
  readonly position: string;
  readonly side: MultiplayerSide;
  readonly own: boolean;
  readonly near: boolean;
  readonly viewer: MultiplayerViewer;
  readonly connected?: boolean | undefined;
};

function SeatTags(
  props: SeatProps & { readonly profileId: string }
): JSX.Element {
  const frame = () => useGamePresentation()(props.game.fen).frame;
  return (
    <>
      <Show when={!props.own}>
        <AccountAutomationLabel profileId={props.profileId} />
      </Show>
      <Show
        when={
          props.connected === false && props.profileId === props.viewer.myId
        }
      >
        <Badge intent="warning" label={<Trans>Offline</Trans>} />
      </Show>
      <For each={frame().seats.facts(props.position, props.side, [])}>
        {(fact) => <Badge intent="neutral" label={fact} />}
      </For>
    </>
  );
}

type SeatFrame = ReturnType<ReturnType<typeof useGamePresentation>>['frame'];

function seatState(
  frame: SeatFrame,
  position: string,
  side: MultiplayerSide
): { readonly kind: 'out'; readonly label: string } | null {
  return frame.seats.out(position, side)
    ? { kind: 'out', label: t`Out` }
    : null;
}

function seatActive(props: SeatProps, profileId: string): boolean {
  return (
    props.game.outcome === 'ongoing' &&
    props.game.turn === profileId &&
    !(props.connected === false && profileId === props.viewer.myId)
  );
}

function seatTestId(props: SeatProps): string {
  if (props.game.red_id) return `multiplayer-seat-${props.side}`;
  return props.near ? 'multiplayer-seat-near' : 'multiplayer-seat-far';
}

/**
 * One side's seat in the list of players: identity, game-specific figures and
 * public facts in the displayed position, and the live clock. `own` is the person's own seat, or White's for a watcher; `near` is
 * the seat the list starts with. They are the same seat until the person
 * flips the board.
 */
export function MultiplayerSeat(props: SeatProps): JSX.Element {
  const presentation = useGamePresentation();
  const frame = () => presentation(props.game.fen).frame;
  const gameSideLabel = useGameSideLabel();
  const profileId = () => multiplayerOwner(props.game, props.side);
  return (
    <GamePlayerChip
      active={seatActive(props, profileId())}
      avatar={
        <UserProfileAvatar
          profileId={profileId()}
          size={GAME_PLAYER_CHIP_AVATAR_SIZE}
        />
      }
      name={props.own ? '' : props.viewer.opponentName}
      nameContent={
        <SeatName
          game={props.game}
          side={props.side}
          profileId={profileId()}
          own={props.own}
          multiple={Boolean(props.game.red_id)}
          viewer={props.viewer}
        />
      }
      nameTag={
        <Show when={props.own && props.viewer.participant}>
          <OwnMark position={props.position} side={props.side} />
        </Show>
      }
      swatch={frameSwatch(frame().seats.look(props.side))}
      swatchLabel={gameSideLabel(props.position, props.side)}
      stat={frame().seats.stat(props.position, props.side)}
      state={seatState(frame(), props.position, props.side)}
      tags={<SeatTags {...props} profileId={profileId()} />}
      trailing={
        <Show
          when={props.game.white_ms !== null && props.game.black_ms !== null}
        >
          <MultiplayerClock
            game={props.game}
            side={props.side}
            muted={props.connected === false}
          />
        </Show>
      }
      dataSet={{
        testid: seatTestId(props),
        side: props.side,
        'profile-id': profileId(),
      }}
    />
  );
}
