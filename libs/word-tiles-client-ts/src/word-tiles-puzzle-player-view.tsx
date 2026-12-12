import type { PuzzlePlayerProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { parseCell } from '@libs/word-tiles-shared-ts/word-tiles-board';
import {
  encodePosition,
  newPosition,
  type WordTilesPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import {
  placementOf,
  puzzleProgress,
  rackTileIds,
  readPuzzle,
  type WordTilesPuzzle,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import { t } from '@lingui/core/macro';
import { TileRack } from '@pkgs/game-board-ui-client-ts/tile-rack';
import { WordTileBoard } from '@pkgs/game-board-ui-client-ts/word-tile-board';
import { WordTileWorkspace } from '@pkgs/game-board-ui-client-ts/word-tile-workbench';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import { CheckIcon, XIcon } from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useThemeLayout } from '@pkgs/ui-root-client-ts/theme-context';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  Show,
  untrack,
} from 'solid-js';
import type { LexiconState } from './use-word-tiles-lexicon';
import {
  assignBlank,
  type Candidate,
  candidateProposal,
  dropTile,
  newCandidate,
  pressCell,
  pressChangesCandidate,
  pressTile,
  rebase,
  recallAll,
} from './word-tiles-candidate';
import {
  boardCells,
  COLUMN_LABELS,
  ROW_LABELS,
  rackTiles,
} from './word-tiles-cells';
import { useWordTilesLook } from './word-tiles-look';
import { WordTilesBlankChooser, WordTilesInset } from './word-tiles-panels';
import { previewCandidate } from './word-tiles-preview';
import { PuzzleBonusContext } from './word-tiles-puzzle-bonus-context';
import {
  PuzzlePlacementFeedback,
  UnreadablePuzzle,
} from './word-tiles-puzzle-feedback';
import { WordTilesPuzzleStatus } from './word-tiles-puzzle-status';

export function framePosition(puzzle: WordTilesPuzzle): WordTilesPosition {
  return { ...newPosition(2, puzzle.lexicon), board: puzzle.board };
}

export function puzzleAction(
  proposal: string,
  ids: readonly number[]
): string | null {
  if (!proposal.startsWith('play:')) return null;
  const entries = proposal
    .slice(5)
    .split('.')
    .map((entry) => {
      const match = /^([a-o]\d{1,2})=(\d+)([A-Z]?)$/.exec(entry);
      const index = match === null ? -1 : ids.indexOf(Number(match[2]));
      return match === null || index < 0
        ? null
        : `${match[1]}=${index}${match[3] ?? ''}`;
    });
  return entries.some((e) => e === null) ? null : `play:${entries.join('.')}`;
}

type PuzzleBoardProps = {
  puzzle: WordTilesPuzzle;
  disabled: boolean;
  state: string;
  lexicon: LexiconState;
  onAction: (action: string) => void;
  onRetryLexicon: () => void;
  onReturnToLibrary: () => void;
};

function createPuzzleBoard(props: PuzzleBoardProps) {
  const ids = createMemo(() => rackTileIds(props.puzzle.rack));
  const hand = () => ids().join(',');
  const base = () => encodePosition(framePosition(props.puzzle));
  const [candidate, setCandidate] = createSignal<Candidate>(
    untrack(() => newCandidate(base(), hand()))
  );
  createEffect(
    () => [base(), hand()] as const,
    ([frame, rack]) => {
      setCandidate((c) => rebase(c, frame, rack));
    }
  );
  const preview = createMemo(() =>
    previewCandidate(framePosition(props.puzzle), candidate(), props.lexicon)
  );
  const progress = () => puzzleProgress(props.state);
  const target = () => props.puzzle.target;
  const complete = () => (progress().score ?? 0) >= target();
  const editable = () => !props.disabled && !complete();
  const shownPosition = createMemo(() => {
    const position = framePosition(props.puzzle);
    if (!complete()) return position;
    const board = position.board.split('');
    for (const tile of placementOf(props.puzzle, progress().played ?? '') ?? [])
      board[tile.cell] = tile.blank ? tile.letter.toLowerCase() : tile.letter;
    return { ...position, board: board.join('') };
  });
  createEffect(
    () => props.state,
    () => {
      setCandidate(recallAll);
    },
    { defer: true }
  );
  const cells = createMemo(() =>
    boardCells(shownPosition(), candidate(), editable())
  );
  const tiles = createMemo(() => rackTiles(candidate(), editable()));
  const submit = () => {
    const proposal = candidateProposal(candidate());
    const action = proposal === null ? null : puzzleAction(proposal, ids());
    if (action !== null) props.onAction(action);
  };
  return {
    submit,
    candidate,
    setCandidate,
    preview,
    progress,
    target,
    complete,
    editable,
    cells,
    tiles,
  };
}

function PuzzleBlank(props: {
  state: Pick<
    ReturnType<typeof createPuzzleBoard>,
    'candidate' | 'setCandidate' | 'cells' | 'target' | 'editable'
  >;
}): JSX.Element {
  return (
    <Show
      when={props.state.editable() && props.state.candidate().blankAt !== null}
    >
      <WordTilesBlankChooser
        testId="word-tiles-puzzle"
        cells={props.state.cells()}
        index={props.state.candidate().blankAt ?? 0}
        summary={t`Target: ${props.state.target()} points`}
        onCancel={() =>
          props.state.setCandidate((c) =>
            c.blankAt === null ? c : pressCell(c, c.blankAt)
          )
        }
        onChoose={(letter) =>
          props.state.setCandidate((c) => assignBlank(c, letter))
        }
      />
    </Show>
  );
}

function PuzzleRack(props: {
  state: ReturnType<typeof createPuzzleBoard>;
  boardId: string;
}): JSX.Element {
  const look = useWordTilesLook();
  return (
    <TileRack
      showPoints={look.showPoints()}
      placement={
        props.state.editable()
          ? {
              boardId: props.boardId,
              place: (id, square) =>
                props.state.setCandidate((c) => dropTile(c, id, square)),
            }
          : undefined
      }
      label={t`Your rack`}
      testId="word-tiles-puzzle-rack"
      tiles={props.state.tiles()}
      onActivate={(id) => {
        if (props.state.editable())
          props.state.setCandidate((c) => pressTile(c, Number(id)));
      }}
    />
  );
}

type PuzzleBoardState = ReturnType<typeof createPuzzleBoard>;

function PuzzleActions(props: {
  state: PuzzleBoardState;
  lexicon: LexiconState;
}): JSX.Element {
  return (
    <StackHorizontal gap="sm" align="center">
      <IconButton
        label={t`Recall tiles`}
        size="lg"
        background="surfaceElevated"
        tooltipFloating
        disabled={
          !props.state.editable() || props.state.candidate().placed.length === 0
        }
        dataSet={{ testid: 'word-tiles-puzzle-recall' }}
        onClick={() => props.state.setCandidate(recallAll)}
      >
        <XIcon />
      </IconButton>
      <StackVertical grow>
        <Button
          title={t`Play word`}
          icon={CheckIcon}
          fullWidth
          disabled={
            !props.state.editable() ||
            props.lexicon.status !== 'ready' ||
            !props.state.preview().playable
          }
          dataSet={{ testid: 'word-tiles-puzzle-submit' }}
          onClick={props.state.submit}
        />
      </StackVertical>
    </StackHorizontal>
  );
}

function PuzzleFeedback(props: {
  state: PuzzleBoardState;
  lexicon: LexiconState;
}): JSX.Element {
  const ready = () =>
    !props.state.complete() &&
    props.state.editable() &&
    props.state.candidate().blankAt === null &&
    props.lexicon.status === 'ready';
  return (
    <StackVertical gap="none">
      <Show when={ready()}>
        <PuzzlePlacementFeedback
          preview={props.state.preview()}
          target={props.state.target()}
          hasPlacement={props.state.candidate().placed.length > 0}
        />
      </Show>
      <PuzzleBonusContext
        cell={props.state
          .cells()
          .find(
            (cell) =>
              parseCell(cell.id) === props.state.candidate().placed.at(-1)?.cell
          )}
      />
    </StackVertical>
  );
}

function pressChanges(
  candidate: Candidate,
  editable: boolean,
  id: string
): boolean {
  const cell = parseCell(id);
  return editable && cell !== null && pressChangesCandidate(candidate, cell);
}

function PuzzleBoardSurface(props: {
  state: PuzzleBoardState;
  boardId: string;
  lexicon: LexiconState;
}): JSX.Element {
  const look = useWordTilesLook();
  const layout = useThemeLayout();
  return (
    <WordTileWorkspace
      board={
        <StackVertical
          paddingX={layout.breakpoint() === 'tablet' ? 'lg' : undefined}
        >
          <WordTileBoard
            dropBoardId={props.boardId}
            measure="compact"
            label={t`Puzzle board, fifteen columns and fifteen rows`}
            testId="word-tiles-puzzle"
            columnLabels={COLUMN_LABELS}
            rowLabels={ROW_LABELS}
            cells={props.state.cells()}
            squareText={look.squareText()}
            showPoints={look.showPoints()}
            canActivate={(id) =>
              pressChanges(props.state.candidate(), props.state.editable(), id)
            }
            onActivate={(id) => {
              const cell = parseCell(id);
              if (props.state.editable() && cell !== null)
                props.state.setCandidate((c) => pressCell(c, cell));
            }}
          />
        </StackVertical>
      }
      feedback={
        <WordTilesInset>
          <PuzzleFeedback state={props.state} lexicon={props.lexicon} />
        </WordTilesInset>
      }
      rack={
        <Show when={!props.state.complete()}>
          <WordTilesInset>
            <PuzzleRack state={props.state} boardId={props.boardId} />
          </WordTilesInset>
        </Show>
      }
      actions={
        <Show when={!props.state.complete()}>
          <WordTilesInset>
            <PuzzleActions state={props.state} lexicon={props.lexicon} />
          </WordTilesInset>
        </Show>
      }
    />
  );
}

function PuzzleBoard(props: PuzzleBoardProps): JSX.Element {
  const mode = useLayoutMode();
  const state = createPuzzleBoard(props);
  const boardId = createUniqueId();
  const { candidate, setCandidate, progress, target, complete } = state;
  const { editable, cells } = state;
  return (
    <StackVertical
      gap="xs"
      padding={mode() === 'compact' ? 'none' : 'lg'}
      width="full"
      maxWidth={mode() === 'compact' ? undefined : 'prose'}
    >
      <WordTilesInset>
        <StackVertical gap="sm" paddingY="sm">
          <WordTilesPuzzleStatus
            target={target()}
            score={progress().score}
            complete={complete()}
            disabled={props.disabled}
            lexicon={props.lexicon}
            onReturnToLibrary={props.onReturnToLibrary}
            onRetryLexicon={props.onRetryLexicon}
          />
        </StackVertical>
      </WordTilesInset>
      <Show when={!complete()}>
        <PuzzleBlank
          state={{ candidate, setCandidate, cells, target, editable }}
        />
      </Show>
      <PuzzleBoardSurface
        state={state}
        boardId={boardId}
        lexicon={props.lexicon}
      />
    </StackVertical>
  );
}

export type WordTilesPuzzlePlayerViewProps = PuzzlePlayerProps & {
  /** The word list the puzzle pins: loading, ready, or unavailable. */
  readonly lexicon: LexiconState;
  readonly onRetryLexicon: () => void;
  /** Open the existing puzzle library without changing the attempt. */
  readonly onReturnToLibrary: () => void;
};

/**
 * A one-move Word Tiles challenge, presentational: the target, the last
 * move's score, the frozen board and the rack, the move's preview against
 * the word list, and play or recall. `WordTilesPuzzlePlayer` loads the word
 * list the puzzle pins.
 */
export function WordTilesPuzzlePlayerView(
  props: WordTilesPuzzlePlayerViewProps
): JSX.Element {
  const puzzle = createMemo(() => readPuzzle(props.definition));
  return (
    <Show
      when={(() => {
        const read = puzzle();
        return read.valid ? read.value : null;
      })()}
      fallback={
        <UnreadablePuzzle onReturnToLibrary={props.onReturnToLibrary} />
      }
    >
      {(read) => (
        <PuzzleBoard
          puzzle={read()}
          disabled={props.disabled}
          state={props.state}
          lexicon={props.lexicon}
          onReturnToLibrary={props.onReturnToLibrary}
          onAction={props.onAction}
          onRetryLexicon={props.onRetryLexicon}
        />
      )}
    </Show>
  );
}
