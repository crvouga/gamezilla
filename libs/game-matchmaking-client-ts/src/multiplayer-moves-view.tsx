import { t } from '@lingui/core/macro';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import {
  FixedGameSession,
  StageDetails,
} from '@pkgs/game-ui-client-ts/game-session-layout';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ArrowKeyGroup } from '@pkgs/ui-root-client-ts/arrow-key-group';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CopyToClipboardField } from '@pkgs/ui-root-client-ts/copy-to-clipboard-field';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
  RefreshCwIcon,
  ScrollTextIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { MultiplayerBoardSlot } from './matchmaking-screen-view';
import type {
  MultiplayerGameCommands,
  MultiplayerGameView,
  MultiplayerMovesShown,
  MultiplayerRecordView,
} from './multiplayer-game-view';
import { MultiplayerMoveList } from './multiplayer-move-list';
import {
  type MultiplayerPlaceFrame,
  MultiplayerStagePlace,
} from './multiplayer-place-frame';

type MovesProps = MultiplayerPlaceFrame & {
  readonly title: string;
  /** The seats around the board on the position chosen here. */
  readonly board: MultiplayerBoardSlot | undefined;
  /** The line that says where the game stands. */
  readonly status: JSX.Element;
  readonly game: MultiplayerGameView;
  readonly commands: MultiplayerGameCommands;
};

type StepsProps = {
  readonly moves: MultiplayerMovesShown;
  readonly commands: MultiplayerGameCommands;
};

function Reviewing(props: StepsProps): JSX.Element {
  return (
    <Show when={props.moves.reviewing}>
      {(reviewing) => (
        <StackHorizontal
          align="center"
          justify="between"
          gap="sm"
          width="full"
          testId="multiplayer-reviewing"
        >
          <P variant="label" role="status" lines={1}>
            <VisuallyHidden>
              <Show
                when={reviewing().after}
                fallback={
                  <Trans>
                    You are reviewing an earlier position, at the start of the
                    game. No piece can be moved on it.
                  </Trans>
                }
              >
                {(move) => (
                  <Trans>
                    You are reviewing an earlier position, after {move()}. No
                    piece can be moved on it.
                  </Trans>
                )}
              </Show>
            </VisuallyHidden>
            <Text variant="inherit" aria-hidden>
              <Show
                when={reviewing().after}
                fallback={<Trans>At the start</Trans>}
              >
                {(move) => <Trans>After {move()}</Trans>}
              </Show>
            </Text>
          </P>
          <Button
            title={
              <Trans>
                Return<VisuallyHidden> to current position</VisuallyHidden>
              </Trans>
            }
            icon={ChevronsRightIcon}
            size="sm"
            variant="outline"
            intent="neutral"
            onClick={props.commands.returnToCurrent}
            dataSet={{ testid: 'multiplayer-return-to-current' }}
          />
        </StackHorizontal>
      )}
    </Show>
  );
}

function ReviewStart(props: StepsProps): JSX.Element {
  return (
    <Button
      title={
        <Trans>
          <VisuallyHidden>Go to the </VisuallyHidden>Start
        </Trans>
      }
      icon={ChevronsLeftIcon}
      size="sm"
      variant="outline"
      intent="neutral"
      disabled={props.moves.shownPly === 0}
      onClick={props.commands.goToStart}
      dataSet={{ testid: 'multiplayer-review-start' }}
    />
  );
}

function ReviewCurrent(props: StepsProps): JSX.Element {
  return (
    <Button
      title={
        <Trans>
          <VisuallyHidden>Return to the </VisuallyHidden>Current
          <VisuallyHidden> position</VisuallyHidden>
        </Trans>
      }
      icon={ChevronsRightIcon}
      size="sm"
      variant="outline"
      intent="neutral"
      disabled={props.moves.reviewing === null}
      onClick={props.commands.returnToCurrent}
      dataSet={{ testid: 'multiplayer-review-current' }}
    />
  );
}

function ReviewSteps(props: StepsProps): JSX.Element {
  return (
    <>
      <Button
        title={
          <Trans>
            Back<VisuallyHidden> one move</VisuallyHidden>
          </Trans>
        }
        icon={ChevronLeftIcon}
        size="sm"
        variant="outline"
        intent="neutral"
        disabled={props.moves.shownPly === 0}
        onClick={props.commands.stepBack}
        dataSet={{ testid: 'multiplayer-review-back' }}
      />
      <Button
        title={
          <Trans>
            Forward<VisuallyHidden> one move</VisuallyHidden>
          </Trans>
        }
        icon={ChevronRightIcon}
        size="sm"
        variant="outline"
        intent="neutral"
        disabled={props.moves.reviewing === null}
        onClick={props.commands.stepForward}
        dataSet={{ testid: 'multiplayer-review-forward' }}
      />
    </>
  );
}

function GameRecord(props: {
  readonly record: MultiplayerRecordView;
  readonly copy: (text: string) => Promise<void>;
}): JSX.Element {
  return (
    <StackVertical gap="md">
      <CopyToClipboardField
        label={<Trans>Game record</Trans>}
        helperText={t`Copy the complete game record.`}
        copiedLabel={t`Game record copied`}
        value={props.record.record}
        copy={props.copy}
        dataSet={{ testid: 'multiplayer-game-record' }}
        triggerDataSet={{ testid: 'multiplayer-copy-game-record' }}
      />
      <CopyToClipboardField
        label={<Trans>Final position</Trans>}
        copiedLabel={t`Final position copied`}
        value={props.record.finalPosition}
        copy={props.copy}
        dataSet={{ testid: 'multiplayer-final-position' }}
        triggerDataSet={{ testid: 'multiplayer-copy-final-position' }}
      />
    </StackVertical>
  );
}

function MoveSteps(
  props: StepsProps & {
    readonly flip: MultiplayerGameView['flip'];
  }
): JSX.Element {
  return (
    <ArrowKeyGroup
      aria-label={t`Moves. The left and right arrow keys step through them.`}
      onPrevious={props.commands.stepBack}
      onNext={props.commands.stepForward}
      testId="multiplayer-moves"
    >
      <GameActionBar aria-label={t`Moves`} items={[]}>
        <ReviewStart {...props} />
        <ReviewSteps {...props} />
        <ReviewCurrent {...props} />
        <Show when={props.flip}>
          {(flip) => (
            <Button
              title={<Trans>Flip board</Trans>}
              icon={RefreshCwIcon}
              size="sm"
              variant="ghost"
              intent="neutral"
              aria-pressed={flip().flipped}
              onClick={props.commands.flip}
              dataSet={{ testid: 'multiplayer-flip-board' }}
            />
          )}
        </Show>
      </GameActionBar>
    </ArrowKeyGroup>
  );
}

/**
 * Stepping through the moves of the matched game on this device's own
 * board: choose a move, step back and forward, go to either end. The board
 * shows the position chosen here and takes no move while it is an earlier
 * one; leaving returns it to the game as it stands. Once the game is over
 * with a result, its record and final position can be copied from here.
 */
export function MultiplayerMovesView(props: MovesProps): JSX.Element {
  return (
    <MultiplayerStagePlace {...props} title={props.title}>
      <FixedGameSession
        notices={props.notices}
        status={
          <Show
            when={props.game.moves?.reviewing && props.game.moves}
            fallback={props.status}
          >
            {(moves) => (
              <>
                <VisuallyHidden>{props.status}</VisuallyHidden>
                <Reviewing moves={moves()} commands={props.commands} />
              </>
            )}
          </Show>
        }
        history={
          <>
            <Show when={props.game.moves}>
              {(moves) => (
                <MultiplayerMoveList
                  moves={moves()}
                  perTurn={props.game.players}
                  onChoose={props.commands.chooseMove}
                />
              )}
            </Show>
            <Show when={props.game.record}>
              {(record) => (
                <StageDetails
                  label={t`Game record`}
                  icon={ScrollTextIcon}
                  testId="multiplayer-open-record"
                >
                  <GameRecord record={record()} copy={props.commands.copy} />
                </StageDetails>
              )}
            </Show>
          </>
        }
        actions={
          <Show when={props.game.moves}>
            {(moves) => (
              <MoveSteps
                moves={moves()}
                commands={props.commands}
                flip={props.game.flip}
              />
            )}
          </Show>
        }
      >
        {(information) => props.board?.({ information }) ?? information}
      </FixedGameSession>
    </MultiplayerStagePlace>
  );
}
