import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { GameActionBar } from '@pkgs/ui-root-client-ts/game-action-bar';
import { GameActionButton } from '@pkgs/ui-root-client-ts/game-action-button';
import { GameScreen } from '@pkgs/ui-root-client-ts/game-screen';
import { FixedGameSession } from '@pkgs/ui-root-client-ts/game-session-layout';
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

type Props = FramePlaceProps;

function NextActions(props: Props): JSX.Element {
  return (
    <GameActionBar aria-label={t`What next`} items={[]} width="content">
      <Show
        when={props.next.plays}
        fallback={
          <Button
            title={<Trans>Back to the space</Trans>}
            variant="solid"
            onClick={() => props.onBack()}
            dataSet={{ testid: 'game-session-back' }}
          />
        }
      >
        <Show
          when={props.next.canCreate}
          fallback={
            <Button
              title={<Trans>Back to the space</Trans>}
              variant="solid"
              onClick={() => props.onBack()}
              dataSet={{ testid: 'game-session-back' }}
            />
          }
        >
          <Show
            when={props.phase === 'cancelled'}
            fallback={
              <>
                <GameActionButton
                  title={
                    <Show
                      when={props.error !== ''}
                      fallback={<Trans>Rematch</Trans>}
                    >
                      <Trans>Retry rematch</Trans>
                    </Show>
                  }
                  variant="solid"
                  dataSet={{ testid: 'game-session-rematch' }}
                  operation={() => props.onChoose({ operation: 'rematch' })}
                />
                <GameActionButton
                  title={<Trans>New game</Trans>}
                  variant="outline"
                  dataSet={{ testid: 'game-session-new' }}
                  operation={() =>
                    props.onChoose({ operation: 'create', mode: props.mode })
                  }
                />
              </>
            }
          >
            <GameActionButton
              title={<Trans>New game</Trans>}
              variant="solid"
              dataSet={{ testid: 'game-session-new' }}
              operation={() =>
                props.onChoose({ operation: 'create', mode: props.mode })
              }
            />
            <GameActionButton
              title={<Trans>Rematch</Trans>}
              dataSet={{ testid: 'game-session-rematch' }}
              operation={() => props.onChoose({ operation: 'rematch' })}
            />
          </Show>
        </Show>
      </Show>
      <Show when={props.next.reviewable}>
        <Button
          title={<Trans>Review</Trans>}
          aria-label={t`Review moves`}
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
          phase: props.phase,
          place: props.place.screen,
        }}
        notices={
          <>
            <FrameConnectionNotice connection={props.connection} afterGame />
            <FrameErrorView text={props.error} line />
          </>
        }
        sheet={
          <Show when={!props.confirming}>
            <FrameOutcomeCard {...props} />
          </Show>
        }
        status={<FrameStatusView status={props.status} spokenOnly />}
        actions={<NextActions {...props} />}
        history={<FrameMovesCard {...props} />}
      >
        {(information) => <FrameStage {...props} information={information} />}
      </FixedGameSession>
    </GameScreen>
  );
}
