import { t } from '@lingui/core/macro';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  ArrowLeftIcon,
  Gamepad2Icon,
  HistoryIcon,
  ListIcon,
  RefreshCwIcon,
} from '@pkgs/ui-root-client-ts/icons';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { FrameMovesCard } from './game-frame-moves-view';
import { FrameOutcomeCard } from './game-frame-outcome-card';
import { FrameStage } from './game-frame-stage';
import {
  FrameConnectionNotice,
  FrameErrorView,
  FrameStatusView,
} from './game-frame-status-view';
import { FrameFacts } from './game-session-board-layout';
import type { FramePlaceProps } from './game-session-screen-view';
import { createRailCommands } from './use-rail-commands';

type Props = FramePlaceProps;

function BackToSpaceButton(props: Props): JSX.Element {
  return (
    <Button
      title={<Trans>Back to the space</Trans>}
      icon={ArrowLeftIcon}
      variant="solid"
      onClick={() => props.onBack()}
      dataSet={{ testid: 'game-session-back' }}
    />
  );
}

function useStartsNextGame(props: Props): () => boolean {
  const session = useSpaceSessionStatus();
  return () => !session?.readOnly && props.next.plays && props.next.canCreate;
}

function FinishedGameActions(
  props: Props & { variant?: 'solid' | 'outline' }
): JSX.Element {
  return (
    <GameActionButton
      title={
        <Show when={props.error !== ''} fallback={<Trans>Rematch</Trans>}>
          <Trans>Retry rematch</Trans>
        </Show>
      }
      icon={RefreshCwIcon}
      variant={props.variant ?? 'solid'}
      dataSet={{ testid: 'game-session-rematch' }}
      operation={() => props.onChoose({ operation: 'rematch' })}
    />
  );
}

function ResultPrimaryAction(props: Props): JSX.Element {
  const startsNextGame = useStartsNextGame(props);
  return (
    <Show when={startsNextGame()} fallback={<BackToSpaceButton {...props} />}>
      <Show
        when={props.phase === 'cancelled'}
        fallback={<FinishedGameActions {...props} />}
      >
        <GameActionButton
          title={<Trans>New game</Trans>}
          icon={Gamepad2Icon}
          variant="solid"
          dataSet={{ testid: 'game-session-new' }}
          operation={() =>
            props.onChoose({ operation: 'create', mode: props.mode })
          }
        />
      </Show>
    </Show>
  );
}

function NextActions(props: Props): JSX.Element {
  const startsNextGame = useStartsNextGame(props);
  return (
    <GameActionBar aria-label={t`What next`} items={[]} width="content">
      <Show when={startsNextGame()}>
        <Show
          when={props.phase === 'cancelled'}
          fallback={
            <GameActionButton
              title={<Trans>New game</Trans>}
              icon={Gamepad2Icon}
              variant="outline"
              dataSet={{ testid: 'game-session-new' }}
              operation={() =>
                props.onChoose({ operation: 'create', mode: props.mode })
              }
            />
          }
        >
          <FinishedGameActions {...props} variant="outline" />
        </Show>
      </Show>
      <Show when={props.next.reviewable}>
        <Button
          title={<Trans>Review</Trans>}
          aria-label={t`Review moves`}
          icon={HistoryIcon}
          variant="outline"
          intent="neutral"
          onClick={() => {
            props.onSeek(0);
            props.onOpen({ screen: 'moves' });
          }}
          dataSet={{ testid: 'game-session-review-start' }}
        />
      </Show>
      <Show when={props.record?.history}>
        <Button
          title={<Trans>History</Trans>}
          aria-label={t`History and stats`}
          icon={ListIcon}
          variant="outline"
          intent="neutral"
          onClick={() => props.onOpenHistory()}
          dataSet={{ testid: 'game-session-history-stats' }}
        />
      </Show>
    </GameActionBar>
  );
}

/**
 * The result place, once the game is over or called off: the whole final
 * position with the people around it, and beside it (under it on a phone)
 * a card that says what happened and every player's finish
 * (`FrameOutcomeCard`), then what to do next in the bar.
 */
export function FrameResultPlace(
  props: Props & { readonly confirming: boolean }
): JSX.Element {
  const rail = createRailCommands();
  return (
    <GameScreen
      screenId="game-session-result"
      title={props.title}
      compactInset={props.table.compactInset}
      facts={<FrameFacts {...props} />}
    >
      <FixedGameSession
        dataSet={{
          component: 'GameSessionContent',
          testid: 'game-session-content',
          ...(rail.inline() ? {} : { 'bottom-actions': '' }),
          phase: props.phase,
          place: props.place.screen,
        }}
        notices={
          <>
            <FrameConnectionNotice connection={props.connection} afterGame />
            <FrameErrorView text={props.error} />
          </>
        }
        sheet={
          <Show when={!props.confirming}>
            <FrameOutcomeCard {...props} />
          </Show>
        }
        status={<FrameStatusView status={props.status} spokenOnly />}
        primaryAction={<ResultPrimaryAction {...props} />}
        actions={<NextActions {...props} />}
        history={<FrameMovesCard {...props} />}
      >
        {(information) => <FrameStage {...props} information={information} />}
      </FixedGameSession>
    </GameScreen>
  );
}
