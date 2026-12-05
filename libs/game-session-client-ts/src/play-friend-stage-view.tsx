import { t } from '@lingui/core/macro';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ArrowLeftRightIcon,
  CheckIcon,
  CircleStopIcon,
  CrownIcon,
  EllipsisIcon,
  PlayIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { P } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import {
  FrameDrawOfferLine,
  FrameStageConditionLine,
  FrameStatusView,
  frameStageHeldUp,
} from './game-frame-status-view';
import type { FramePlaySeat } from './game-frame-view-types';
import {
  FrameFacts,
  GameSessionBoardLayout,
} from './game-session-board-layout';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps;

function moverName(props: Props): string | null {
  const seats = [props.table.near, ...props.table.others].filter(
    (seat): seat is FramePlaySeat => seat !== null && seat.deciding
  );
  return seats.length === 1 ? (seats[0]?.plainName ?? null) : null;
}

function realTime(props: Props): boolean {
  return props.record !== null && !props.record.turns;
}

function lineSpokenOnly(props: Props): boolean {
  const status = props.status;
  if (status === null || !status.plainTurn || status.sending) return false;
  if (status.tone !== 'neutral') return false;
  return realTime(props);
}

function PlayLine(props: Props): JSX.Element {
  const status = (): Props['status'] => {
    const line = props.status;
    if (line === null || !line.plainTurn) return line;
    if (line.emphasis === 'yours')
      return { ...line, description: t`Your turn.` };
    const name = moverName(props);
    return name === null ? line : { ...line, description: t`${name} to move.` };
  };
  return (
    <FrameStatusView
      status={status()}
      arena={realTime(props)}
      quiet
      spokenOnly={lineSpokenOnly(props)}
    />
  );
}

export function commandsOffered(props: Props): boolean {
  return (
    props.play.canOfferDraw ||
    props.play.offerAgainLater ||
    props.play.canResign ||
    props.play.canCancel ||
    props.record?.history === true
  );
}

function HeldActions(props: Props): JSX.Element {
  return (
    <>
      <Show when={props.play.heldOfferDraw}>
        <Button
          title={<Trans>Offer draw</Trans>}
          icon={ArrowLeftRightIcon}
          variant="outline"
          intent="neutral"
          disabled
          dataSet={{ testid: 'game-session-offer-draw-held' }}
        />
      </Show>
      <Show when={props.play.heldResign}>
        <Button
          title={<Trans>Resign</Trans>}
          icon={CircleStopIcon}
          variant="outline"
          intent="neutral"
          disabled
          dataSet={{ testid: 'game-session-resign-held' }}
        />
      </Show>
    </>
  );
}

function PlayPrimaryAction(props: Props): JSX.Element {
  return (
    <Show
      when={!(props.stopped && props.onReopen !== undefined)}
      fallback={
        <Button
          title={<Trans>Reopen game</Trans>}
          icon={PlayIcon}
          variant="solid"
          onClick={() => props.onReopen?.()}
          dataSet={{ testid: 'game-session-reopen' }}
        />
      }
    >
      <Show
        when={props.play.canAnswerDraw}
        fallback={
          <Show when={props.play.canClaimWin}>
            <GameActionButton
              title={<Trans>Claim the win</Trans>}
              icon={CrownIcon}
              variant="solid"
              dataSet={{ testid: 'game-session-claim-win' }}
              operation={() => props.onChoose({ operation: 'claimWin' })}
            />
          </Show>
        }
      >
        <GameActionButton
          title={
            <Trans>
              Accept<VisuallyHidden> draw</VisuallyHidden>
            </Trans>
          }
          icon={CheckIcon}
          variant="solid"
          dataSet={{ testid: 'game-session-agree' }}
          operation={() => props.onChoose({ operation: 'agree' })}
        />
      </Show>
    </Show>
  );
}

function StoppedActions(props: Props): JSX.Element {
  return (
    <Show when={commandsOffered(props)}>
      <GameActionBar items={[]} aria-label={t`Game actions`} width="content">
        <Button
          title={<Trans>Game menu</Trans>}
          variant="outline"
          intent="neutral"
          icon={EllipsisIcon}
          onClick={() => props.onOpen({ screen: 'commands' })}
          dataSet={{ testid: 'game-session-commands' }}
        />
      </GameActionBar>
    </Show>
  );
}

function PlayActions(props: Props): JSX.Element {
  return (
    <Show
      when={!(props.stopped && props.onReopen !== undefined)}
      fallback={<StoppedActions {...props} />}
    >
      <LiveActions {...props} />
    </Show>
  );
}

function LiveActions(props: Props): JSX.Element {
  return (
    <GameActionBar
      aria-label={t`Game actions`}
      items={props.play.sessionActions}
      width="content"
      dataSet={{ answering: String(props.play.canAnswerDraw) }}
    >
      <Show when={props.play.canAnswerDraw}>
        <GameActionButton
          title={
            <Trans>
              Decline<VisuallyHidden> draw</VisuallyHidden>
            </Trans>
          }
          icon={XIcon}
          dataSet={{ testid: 'game-session-reject' }}
          operation={() => props.onChoose({ operation: 'reject' })}
        />
      </Show>
      <Show when={props.play.canOfferDraw && !props.menuMatchCommands}>
        <GameActionButton
          title={<Trans>Offer draw</Trans>}
          icon={ArrowLeftRightIcon}
          dataSet={{ testid: 'game-session-offer-draw' }}
          operation={() => props.onChoose({ operation: 'offer' })}
        />
      </Show>
      <Show
        when={
          props.play.canResign &&
          !props.play.canAnswerDraw &&
          !props.menuMatchCommands
        }
      >
        <Button
          title={<Trans>Resign</Trans>}
          icon={CircleStopIcon}
          variant="outline"
          intent="danger"
          onClick={() => props.onConfirm('resign')}
          dataSet={{ testid: 'game-session-resign-now' }}
        />
      </Show>
      <HeldActions {...props} />
      <Show when={commandsOffered(props)}>
        <Button
          title={<Trans>Game menu</Trans>}
          variant="outline"
          intent="neutral"
          icon={EllipsisIcon}
          onClick={() => props.onOpen({ screen: 'commands' })}
          dataSet={{ testid: 'game-session-commands' }}
        />
      </Show>
    </GameActionBar>
  );
}

function StageStatusLine(props: Props): JSX.Element {
  return (
    <>
      <Show when={props.connection === 'offline-local'}>
        <P variant="caption" tone="default" role="status">
          <Trans>You're offline. Your local game can continue.</Trans>
        </P>
      </Show>
      <Show
        when={props.phase === 'active' && props.viewerSide === null}
        fallback={
          <Show
            when={!frameStageHeldUp(props)}
            fallback={<FrameStageConditionLine {...props} />}
          >
            <Show
              when={props.play.drawOffered}
              fallback={<PlayLine {...props} />}
            >
              <FrameDrawOfferLine play={props.play} people={props.people} />
            </Show>
          </Show>
        }
      >
        <P
          variant="caption"
          tone="secondary"
          align="center"
          testId="game-session-watching"
        >
          <Show
            when={props.status?.plainTurn ? props.status : null}
            fallback={
              <Trans>You're watching. Moves appear as they're played.</Trans>
            }
          >
            {(line) => (
              <Show
                when={moverName(props)}
                fallback={<Trans>You're watching. {line().description}</Trans>}
              >
                {(name) => <Trans>You're watching. {name()} to move.</Trans>}
              </Show>
            )}
          </Show>
        </P>
      </Show>
    </>
  );
}

export function PlayFriendStagePlace(props: Props): JSX.Element {
  return (
    <GameSessionBoardLayout
      {...props}
      facts={<FrameFacts {...props} />}
      statusLine={<StageStatusLine {...props} />}
      primaryAction={<PlayPrimaryAction {...props} />}
      actions={<PlayActions {...props} />}
    />
  );
}
