import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import { t } from '@lingui/core/macro';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameLobbyDock } from '@pkgs/game-ui-client-ts/game-lobby';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { SwapText } from '@pkgs/ui-root-client-ts/swap-text';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { frameStartLine } from './game-frame-setup-copy';
import type { FrameStart } from './game-frame-view-types';

type Choose = (input: GameSessionInput) => Promise<void>;

type StartProps = {
  readonly start: FrameStart;
  readonly onChoose: Choose;
  readonly onReady: () => Promise<void>;
  /**
   * The viewer is the only person at the table, every other seat a bot's:
   * Start gives their readiness and starts in one press, so there is no
   * readiness to give first. Absent wherever another person plays.
   */
  readonly onStart?: (() => Promise<void>) | undefined;
  /**
   * Opens the person's private setup. While theirs is incomplete, arranging
   * it is the thing to do next, in place of a readiness they cannot give.
   */
  readonly onArrange?: (() => void) | undefined;
  /**
   * No connection: Start says what pressing it does now, so the timing
   * stays in view after the notice is dismissed.
   */
  readonly offline?: boolean | undefined;
  /**
   * A seat the viewer may fill is what holds the game back: the way to fill
   * it (its label says how) leads, and readiness stays a quiet command.
   */
  readonly fillSeat?: FrameFillSeat | undefined;
};

export type FrameFillSeat = {
  readonly invite: boolean;
  readonly onOpen: () => void;
};

function mustArrange(props: StartProps): boolean {
  const readiness = props.start.readiness;
  return (
    props.onArrange !== undefined &&
    readiness !== null &&
    !readiness.ready &&
    readiness.blocked
  );
}

function mustGetReady(start: FrameStart): boolean {
  return start.readiness !== null && !start.readiness.ready;
}

function startsAtOnce(props: StartProps): boolean {
  const { reason, readiness, canStart } = props.start;
  return (
    props.onStart !== undefined &&
    canStart &&
    readiness !== null &&
    !readiness.ready &&
    !readiness.blocked &&
    reason?.kind === 'unready' &&
    reason.count === 1
  );
}

/**
 * The person's own readiness: getting ready is the filled command while
 * they are not; taking it back is an outlined one of the same size once they are.
 */
export function FrameReadinessButton(props: StartProps): JSX.Element {
  const quiet = (ready: boolean): boolean =>
    ready || props.fillSeat !== undefined;
  return (
    <Show when={startsAtOnce(props) ? null : props.start.readiness}>
      {(readiness) => (
        <GameActionButton
          title={
            <Show when={readiness().ready} fallback={<Trans>I'm ready</Trans>}>
              <Trans>I'm not ready</Trans>
            </Show>
          }
          dataSet={{ testid: 'game-session-ready' }}
          variant={quiet(readiness().ready) ? 'outline' : 'solid'}
          size="lg"
          disabled={!readiness().ready && readiness().blocked}
          operation={() =>
            readiness().ready
              ? props.onChoose({ operation: 'unready' })
              : props.onReady()
          }
        />
      )}
    </Show>
  );
}

function StartButton(props: StartProps): JSX.Element {
  return (
    <Show
      when={
        props.start.canStart &&
        (!mustGetReady(props.start) || startsAtOnce(props)) &&
        props.fillSeat === undefined
      }
    >
      <GameActionButton
        title={
          <Show
            when={props.offline === true}
            fallback={<Trans>Start game</Trans>}
          >
            <Trans>Start when back online</Trans>
          </Show>
        }
        dataSet={{ testid: 'game-session-start' }}
        variant="solid"
        size="lg"
        operation={() =>
          props.onStart?.() ?? props.onChoose({ operation: 'start' })
        }
        disabled={props.start.reason !== null && !startsAtOnce(props)}
      />
    </Show>
  );
}

function FillSeatButton(props: { readonly fill: FrameFillSeat }): JSX.Element {
  const title = (): JSX.Element =>
    props.fill.invite ? (
      <Trans>Invite a player</Trans>
    ) : (
      <Trans>Choose who sits here</Trans>
    );
  return (
    <Button
      title={title()}
      variant="solid"
      size="lg"
      onClick={() => props.fill.onOpen()}
      dataSet={{ testid: 'game-session-fill-seat' }}
    />
  );
}

function ReadinessCommand(props: StartProps): JSX.Element {
  return (
    <Show
      when={mustArrange(props)}
      fallback={<FrameReadinessButton {...props} />}
    >
      <Button
        title={<Trans>Arrange your setup</Trans>}
        variant={props.fillSeat === undefined ? 'solid' : 'outline'}
        size="lg"
        onClick={() => props.onArrange?.()}
        dataSet={{ testid: 'game-session-setup-arrange' }}
      />
    </Show>
  );
}

function startLine(
  start: FrameStart,
  invitedTo?: string,
  offline?: boolean,
  atOnce?: boolean
): string {
  const reason = atOnce === true ? null : start.reason;
  if (reason === null && offline === true)
    return t`Ready to start once you're back online.`;
  if (reason?.kind === 'invitations' && invitedTo !== undefined)
    return t`Accept to play ${invitedTo}, or decline.`;
  const last =
    reason?.kind === 'unready' && reason.count === 1 && mustGetReady(start);
  if (!last) return frameStartLine(reason);
  return start.canStart
    ? t`Everyone else is in. Get ready to start.`
    : t`Everyone else is ready. Get ready to play.`;
}

type StartFacts = StartProps & {
  readonly invitedTo?: string | undefined;
  readonly watching?: boolean | undefined;
};

function StartStatus(props: StartFacts): JSX.Element {
  return (
    <Show
      when={
        props.watching !== true &&
        !(props.start.hostStarts && !mustGetReady(props.start))
      }
      fallback={
        <>
          <P variant="bodyBold" role="status" testId="game-session-host-starts">
            <Trans>Waiting for the host to start.</Trans>
          </P>
          <P variant="caption" tone="secondary" testId="game-session-startable">
            <SwapText>
              <Show
                when={props.start.reason !== null}
                fallback={<Trans>Everyone is ready.</Trans>}
              >
                {startLine(props.start, props.invitedTo)}
              </Show>
            </SwapText>
          </P>
        </>
      }
    >
      <P variant="bodyBold" role="status" testId="game-session-startable">
        <SwapText>
          {startLine(
            props.start,
            props.invitedTo,
            props.offline,
            startsAtOnce(props)
          )}
        </SwapText>
      </P>
      <Show when={props.start.hostStarts}>
        <P variant="caption" tone="secondary" testId="game-session-host-starts">
          <Show
            when={mustGetReady(props.start)}
            fallback={<Trans>Waiting for the host to start.</Trans>}
          >
            <Trans>The host starts the game once you're ready.</Trans>
          </Show>
        </P>
      </Show>
    </Show>
  );
}

/**
 * Starting the game, in the lobby's dock: why it cannot start yet (or
 * "Ready to start."), then the one thing to do next as the dock's filled
 * command, first. Arranging an incomplete private setup comes first, then
 * getting ready; once the viewer is ready Start leads, held back until the
 * game can start, and taking readiness back is the quiet command under it.
 * Start is not shown before then: one filled command, nothing inert.
 * Someone who may not start it is told the host will. A member with no
 * seat (`seat`) takes one here.
 */
export function FrameStartView(
  props: StartProps & {
    readonly seat?: JSX.Element | undefined;
    /** The side the viewer is invited to play, while they have not answered. */
    readonly invitedTo?: string | undefined;
    /**
     * The viewer only watches: no seat, no invitation, no open seat to take.
     * They are told the host moves the game on.
     */
    readonly watching?: boolean | undefined;
  }
): JSX.Element {
  return (
    <GameLobbyDock status={<StartStatus {...props} />}>
      {props.seat}
      <Show when={props.fillSeat}>
        {(fill) => <FillSeatButton fill={fill()} />}
      </Show>
      <StartButton {...props} />
      <ReadinessCommand {...props} />
    </GameLobbyDock>
  );
}
