import { t } from '@lingui/core/macro';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import {
  CheckIcon,
  HistoryIcon,
  RefreshCwIcon,
  UsersIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { MultiplayerBoardSlot } from './matchmaking-screen-view';
import type {
  MultiplayerGameCommands,
  MultiplayerGameView,
} from './multiplayer-game-view';
import { MultiplayerMoveList } from './multiplayer-move-list';
import {
  type MultiplayerPlaceFrame,
  MultiplayerStagePlace,
} from './multiplayer-place-frame';
import {
  MultiplayerResultCard,
  type MultiplayerResultShown,
} from './multiplayer-result-card';

type ResultProps = MultiplayerPlaceFrame & {
  readonly title: string;
  /** The seats around the board on the final position. */
  readonly board: MultiplayerBoardSlot | undefined;
  /** How the game ended, why, and the rating change: the screen's announcement. */
  readonly result: MultiplayerResultShown | undefined;
  readonly game: MultiplayerGameView;
  readonly commands: MultiplayerGameCommands;
  /** Rematch commands need a connection. */
  readonly online: boolean;
  readonly onMoves: () => void;
  /** The moves sheet is open over the board, with its own list. */
  readonly movesOpen?: boolean | undefined;
};

function AcceptRematchButton(props: ResultProps): JSX.Element {
  return (
    <GameActionButton
      operation={props.commands.acceptRematch}
      icon={CheckIcon}
      disabled={!props.online}
      variant="solid"
      title={
        <Show
          when={props.game.rematchVotes}
          fallback={
            <Trans>
              Accept<VisuallyHidden> the multiplayer</VisuallyHidden> rematch
            </Trans>
          }
        >
          {(votes) => (
            <Trans>
              Accept<VisuallyHidden> the multiplayer</VisuallyHidden> rematch (
              {votes().agreed}/{votes().total})
            </Trans>
          )}
        </Show>
      }
      dataSet={{ testid: 'multiplayer-accept-rematch' }}
    />
  );
}

function RematchOfferedIndicator(props: ResultProps): JSX.Element {
  return (
    <Button
      icon={CheckIcon}
      variant="outline"
      intent="neutral"
      disabled
      title={
        <Show
          when={props.game.rematchVotes}
          fallback={<Trans>Rematch offered</Trans>}
        >
          {(votes) => (
            <Trans>
              Rematch offered ({votes().agreed}/{votes().total})
            </Trans>
          )}
        </Show>
      }
      dataSet={{ testid: 'multiplayer-rematch-offered' }}
    />
  );
}

function RematchSecondary(props: ResultProps): JSX.Element {
  return (
    <Show
      when={props.game.rematch === 'answer'}
      fallback={
        <Show
          when={props.game.rematch === 'offered'}
          fallback={
            <Show when={props.game.rematch === 'offer'}>
              <GameActionButton
                operation={props.commands.offerRematch}
                icon={RefreshCwIcon}
                disabled={!props.online}
                title={
                  <Trans>
                    <VisuallyHidden>Offer a multiplayer </VisuallyHidden>Rematch
                  </Trans>
                }
                dataSet={{ testid: 'multiplayer-offer-rematch' }}
              />
            </Show>
          }
        >
          <RematchOfferedIndicator {...props} />
        </Show>
      }
    >
      <GameActionButton
        operation={props.commands.declineRematch}
        icon={XIcon}
        disabled={!props.online}
        title={
          <Trans>
            Decline<VisuallyHidden> the multiplayer rematch</VisuallyHidden>
          </Trans>
        }
        dataSet={{ testid: 'multiplayer-decline-rematch' }}
      />
    </Show>
  );
}

function NewOpponent(
  props: ResultProps & { variant?: 'solid' | 'outline' }
): JSX.Element {
  const many = () => props.game.players > 2;
  const clock = () => props.game.timeControl;
  return (
    <Show when={props.game.newOpponent}>
      <GameActionButton
        operation={props.commands.newOpponent}
        icon={UsersIcon}
        disabled={!props.online}
        title={
          <>
            <Show
              when={many()}
              fallback={
                <Trans>
                  <VisuallyHidden>Find a </VisuallyHidden>New opponent
                </Trans>
              }
            >
              <Trans>
                <VisuallyHidden>Find </VisuallyHidden>New players
              </Trans>
            </Show>
            <Show when={clock()}>{(control) => <> · {control()}</>}</Show>
          </>
        }
        variant={props.variant ?? 'solid'}
        dataSet={{ testid: 'multiplayer-new-opponent' }}
      />
    </Show>
  );
}

function Review(props: ResultProps): JSX.Element {
  const played = (): boolean =>
    (props.game.moves?.moves.length ?? 0) > 0 || props.game.record !== null;
  return (
    <Show when={played()}>
      <Button
        title={<Trans>Review</Trans>}
        aria-label={
          props.game.moves === null ? t`Game record` : t`Review moves`
        }
        icon={HistoryIcon}
        variant="outline"
        intent="neutral"
        onClick={() => props.onMoves()}
        dataSet={{ testid: 'multiplayer-open-moves' }}
      />
    </Show>
  );
}

function Flip(props: ResultProps): JSX.Element {
  return (
    <Show when={props.game.flip}>
      {(flip) => (
        <Button
          title={<Trans>Flip board</Trans>}
          icon={RefreshCwIcon}
          variant="outline"
          intent="neutral"
          aria-pressed={flip().flipped}
          onClick={props.commands.flip}
          dataSet={{ testid: 'multiplayer-flip-board' }}
        />
      )}
    </Show>
  );
}

function ResultPrimaryAction(props: ResultProps): JSX.Element {
  return (
    <Show
      when={props.game.rematch === 'answer'}
      fallback={
        <NewOpponent {...props} variant="solid" />
      }
    >
      <AcceptRematchButton {...props} />
    </Show>
  );
}

/**
 * The matched game is over: the whole final position, held still, and
 * beside it (under it on a phone) a card that says how it ended and what
 * it did to the person's rating. Then one bar: a new opponent at the same
 * clock, a rematch, and the moves, which also sit beside a wide board.
 */
export function MultiplayerResultView(props: ResultProps): JSX.Element {
  return (
    <MultiplayerStagePlace {...props} title={props.title}>
      <FixedGameSession
        dataSet={{ 'bottom-actions': '' }}
        notices={props.notices}
        status={null}
        sheet={<MultiplayerResultCard result={props.result} />}
        primaryAction={<ResultPrimaryAction {...props} />}
        actions={
          <GameActionBar aria-label={t`What next`} items={[]} width="content">
            <Show when={props.game.rematch === 'answer'}>
              <NewOpponent {...props} variant="outline" />
            </Show>
            <RematchSecondary {...props} />
            <Review {...props} />
            <Flip {...props} />
          </GameActionBar>
        }
        history={
          <Show when={!props.movesOpen && props.game.moves}>
            {(moves) => (
              <GameSection title={<Trans>Moves</Trans>}>
                <MultiplayerMoveList
                  moves={moves()}
                  perTurn={props.game.players}
                  onChoose={(ply) => {
                    props.commands.chooseMove(ply);
                    props.onMoves();
                  }}
                />
              </GameSection>
            )}
          </Show>
        }
      >
        {(information) => props.board?.({ information }) ?? information}
      </FixedGameSession>
    </MultiplayerStagePlace>
  );
}
