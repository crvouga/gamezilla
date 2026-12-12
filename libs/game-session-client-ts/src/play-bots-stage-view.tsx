import { t } from '@lingui/core/macro';
import { CoachLine } from '@pkgs/game-coach-client-ts/coach-line';
import {
  GameActionBar,
  type GameActionItem,
} from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { BoardViewActions } from '@pkgs/space-ui-client-ts/space-shell';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  CrownIcon,
  FlagIcon,
  LightbulbIcon,
  PlayIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { compactChoices, FrameGameMenu } from './game-frame-commands-view';
import {
  FrameFactsView,
  FrameStageConditionLine,
  FrameStatusView,
  frameStageHeldUp,
} from './game-frame-status-view';
import { GameSessionBoardLayout } from './game-session-board-layout';
import type { FramePlaceProps } from './game-session-screen-view';
import { createRailCommands, RAIL_COACH_LINES } from './use-rail-commands';

type Props = FramePlaceProps;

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
    return { ...line, description: t`Bot to move.` };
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

function commandsOffered(props: Props): boolean {
  return (
    props.play.canResign ||
    props.play.canCancel ||
    props.record?.history === true
  );
}

function ClaimWinAction(props: Props): JSX.Element {
  return (
    <Show when={props.play.canClaimWin}>
      <GameActionButton
        title={<Trans>Claim the win</Trans>}
        icon={CrownIcon}
        variant="solid"
        dataSet={{ testid: 'play-bots-claim-win' }}
        operation={() => props.onChoose({ operation: 'claimWin' })}
      />
    </Show>
  );
}

function coachItems(coach: Props['coach']): readonly GameActionItem[] {
  if (coach === null || coach === undefined || coach.hintable === false)
    return [];
  return [
    {
      id: 'hint',
      label: t`Hint`,
      icon: LightbulbIcon,
      testId: 'play-bots-hint',
      onPress: coach.onHint,
      disabled: !coach.canHint,
    },
  ];
}

function quietStatus(props: Props): boolean {
  return (
    props.coach != null &&
    props.status?.plainTurn === true &&
    props.connection !== 'offline-local' &&
    !frameStageHeldUp(props)
  );
}

function PlayActions(props: Props): JSX.Element {
  const rail = createRailCommands();
  return (
    <Show
      when={!(props.stopped && props.onReopen !== undefined)}
      fallback={
        <GameActionBar aria-label={t`Game actions`} items={[]} width="content">
          <Button
            title={<Trans>Reopen game</Trans>}
            icon={PlayIcon}
            variant="solid"
            onClick={() => props.onReopen?.()}
            dataSet={{ testid: 'play-bots-reopen' }}
          />
        </GameActionBar>
      }
    >
      <GameActionBar
        aria-label={t`Game actions`}
        items={[...props.play.sessionActions, ...coachItems(props.coach)]}
        width="content"
      >
        <ClaimWinAction {...props} />
        <Show when={props.play.canResign && !rail.inline()}>
          <Button
            title={<Trans>Resign</Trans>}
            icon={FlagIcon}
            variant="outline"
            intent="danger"
            onClick={() => props.onConfirm('resign')}
            dataSet={{
              testid: compactChoices(props, rail).menu
                ? 'play-bots-resign-now'
                : 'game-session-resign',
            }}
          />
        </Show>
        <Show when={props.play.heldResign}>
          <Button
            title={<Trans>Resign</Trans>}
            icon={FlagIcon}
            variant="outline"
            intent="neutral"
            disabled
            dataSet={{ testid: 'play-bots-resign-held' }}
          />
        </Show>
        <Show
          when={commandsOffered(props)}
          fallback={<BoardViewActions canFlip={props.canFlip} focus />}
        >
          <FrameGameMenu {...props} rail={rail} />
        </Show>
      </GameActionBar>
    </Show>
  );
}

/**
 * Play Bots' board. The opponent is a bot, so there is no draw to offer
 * and nobody else watches the table.
 */
export function PlayBotsStagePlace(props: Props): JSX.Element {
  const rail = createRailCommands();
  return (
    <GameSessionBoardLayout
      {...props}
      facts={<FrameFactsView status={props.status} />}
      statusSpokenOnly={quietStatus(props)}
      coachLine={
        <Show when={props.coach}>
          {(coach) => (
            <CoachLine
              {...coach().line}
              numberOfLines={rail.inline() ? RAIL_COACH_LINES : undefined}
            />
          )}
        </Show>
      }
      statusLine={
        <>
          <Show when={props.connection === 'offline-local'}>
            <P variant="caption" tone="default" role="status">
              <Trans>
                You're offline. Your game against the bot can continue.
              </Trans>
            </P>
          </Show>
          <Show
            when={!frameStageHeldUp(props)}
            fallback={<FrameStageConditionLine {...props} />}
          >
            <PlayLine {...props} />
          </Show>
        </>
      }
      actions={<PlayActions {...props} />}
    />
  );
}
