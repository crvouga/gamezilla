import { t } from '@lingui/core/macro';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ArrowKeyGroup } from '@pkgs/ui-root-client-ts/arrow-key-group';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { CopyToClipboardField } from '@pkgs/ui-root-client-ts/copy-to-clipboard-field';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type {
  MultiplayerGameCommands,
  MultiplayerGameView,
  MultiplayerMovesShown,
  MultiplayerRecordView,
} from './multiplayer-game-view';
import { MultiplayerMoveList } from './multiplayer-move-list';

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

function MoveSteps(props: StepsProps): JSX.Element {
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
      </GameActionBar>
    </ArrowKeyGroup>
  );
}

/**
 * The matched game's moves, a sheet over the board: choose a move, step
 * back and forward, go to either end, and the board behind shows the
 * position chosen here. Closing it returns the board to the game as it
 * stands. Once the game is over, its record and final position can be
 * copied from here.
 */
export function MultiplayerMovesView(props: {
  readonly game: MultiplayerGameView;
  readonly commands: MultiplayerGameCommands;
  readonly onClose: () => void;
}): JSX.Element {
  const close = (): void => {
    props.commands.returnToCurrent();
    props.onClose();
  };
  return (
    <ResponsiveSurface
      visible
      onClose={close}
      title={<Trans>Moves</Trans>}
      size="small"
      closeDataSet={{ testid: 'multiplayer-moves-close' }}
      dataSet={{ screen: 'matchmaking-moves' }}
    >
      <StackVertical gap="md">
        <Show when={props.game.moves}>
          {(moves) => (
            <>
              <Reviewing moves={moves()} commands={props.commands} />
              <MultiplayerMoveList
                moves={moves()}
                perTurn={props.game.players}
                onChoose={props.commands.chooseMove}
              />
              <MoveSteps moves={moves()} commands={props.commands} />
            </>
          )}
        </Show>
        <Show when={props.game.record}>
          {(record) => (
            <GameRecord record={record()} copy={props.commands.copy} />
          )}
        </Show>
      </StackVertical>
    </ResponsiveSurface>
  );
}
