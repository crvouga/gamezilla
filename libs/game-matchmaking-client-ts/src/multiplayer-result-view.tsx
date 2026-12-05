import { t } from '@lingui/core/macro';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { ChevronRightIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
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
import type { MultiplayerPlace } from './multiplayer-places';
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
  readonly onOpen: (place: MultiplayerPlace) => void;
  /** Leaves the matched game (someone who watched it goes back). */
  readonly onLeave?: (() => void) | undefined;
};

function Rematch(props: ResultProps): JSX.Element {
  return (
    <Show
      when={props.game.rematch === 'answer'}
      fallback={
        <Show when={props.game.rematch === 'offer'}>
          <GameActionButton
            operation={props.commands.offerRematch}
            disabled={!props.online}
            title={
              <Trans>
                <VisuallyHidden>Offer a multiplayer </VisuallyHidden>Rematch
              </Trans>
            }
            successLabel={<Trans>Multiplayer rematch offered</Trans>}
            dataSet={{ testid: 'multiplayer-offer-rematch' }}
          />
        </Show>
      }
    >
      <GameActionButton
        operation={props.commands.acceptRematch}
        disabled={!props.online}
        variant="solid"
        title={
          <Trans>
            Accept<VisuallyHidden> the multiplayer</VisuallyHidden> rematch
          </Trans>
        }
        dataSet={{ testid: 'multiplayer-accept-rematch' }}
      />
      <GameActionButton
        operation={props.commands.declineRematch}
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

function NewOpponent(props: ResultProps): JSX.Element {
  const many = () => props.game.players > 2;
  return (
    <Show when={props.game.newOpponent}>
      <GameActionButton
        operation={props.commands.newOpponent}
        title={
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
        }
        variant={props.game.rematch === 'answer' ? 'outline' : 'solid'}
        successLabel={
          <Show
            when={many()}
            fallback={<Trans>Opponent search accepted</Trans>}
          >
            <Trans>Player search accepted</Trans>
          </Show>
        }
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
        variant="outline"
        intent="neutral"
        onClick={() => props.onOpen({ screen: 'moves' })}
        dataSet={{ testid: 'multiplayer-open-moves' }}
      />
    </Show>
  );
}

function Onward(props: ResultProps): JSX.Element {
  return (
    <Show when={props.game.newOpponent || props.game.rematch !== 'none'}>
      <StackHorizontal gap="sm" testId="multiplayer-onward">
        <Show when={props.game.newOpponent}>
          <Button
            title={<Trans>Game options</Trans>}
            variant="ghost"
            intent="neutral"
            size="sm"
            flex={1}
            endIcon={<ChevronRightIcon />}
            onClick={() => props.onOpen({ screen: 'home' })}
            dataSet={{ testid: 'multiplayer-open-find' }}
          />
        </Show>
        <Button
          title={<Trans>Your ratings</Trans>}
          variant="ghost"
          intent="neutral"
          size="sm"
          flex={1}
          endIcon={<ChevronRightIcon />}
          onClick={() => props.onOpen({ screen: 'ratings', from: 'result' })}
          dataSet={{ testid: 'multiplayer-open-ratings' }}
        />
      </StackHorizontal>
    </Show>
  );
}

/**
 * The matched game is over: the whole final position, held still, and
 * beside it (under it on a phone) a card that says how it ended and what
 * it did to the person's rating, with a new game at another clock and
 * their ratings one press away. Then one bar: a new opponent at the same
 * clock, a rematch, and the moves, which also sit beside a wide board.
 */
export function MultiplayerResultView(props: ResultProps): JSX.Element {
  return (
    <MultiplayerStagePlace {...props} title={props.title}>
      <FixedGameSession
        notices={props.notices}
        status={null}
        sheet={<MultiplayerResultCard result={props.result} />}
        sheetFooter={<Onward {...props} />}
        actions={
          <GameActionBar aria-label={t`What next`} items={[]} width="content">
            <Show
              when={
                !props.game.newOpponent &&
                props.game.rematch === 'none' &&
                props.onLeave
              }
            >
              {(leave) => (
                <Button
                  title={<Trans>Back to the space</Trans>}
                  variant="solid"
                  onClick={() => leave()()}
                  dataSet={{ testid: 'multiplayer-back' }}
                />
              )}
            </Show>
            <Show when={props.game.rematch === 'answer'}>
              <Rematch {...props} />
            </Show>
            <NewOpponent {...props} />
            <Show when={props.game.rematch !== 'answer'}>
              <Rematch {...props} />
            </Show>
            <Review {...props} />
          </GameActionBar>
        }
        history={
          <Show when={props.game.moves}>
            {(moves) => (
              <GameSection title={<Trans>Moves</Trans>}>
                <MultiplayerMoveList
                  moves={moves()}
                  perTurn={props.game.players}
                  onChoose={(ply) => {
                    props.commands.chooseMove(ply);
                    props.onOpen({ screen: 'moves' });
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
