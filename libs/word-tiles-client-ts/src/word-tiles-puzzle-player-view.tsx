import type { PuzzlePlayerProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { formatAction } from '@libs/word-tiles-shared-ts/word-tiles-action';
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
  withinInventory,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import { replayRelay } from '@libs/word-tiles-shared-ts/word-tiles-relay';
import { t } from '@lingui/core/macro';
import { TileRack } from '@pkgs/game-board-ui-client-ts/tile-rack';
import { WordTileBoard } from '@pkgs/game-board-ui-client-ts/word-tile-board';
import { WordTileWorkspace } from '@pkgs/game-board-ui-client-ts/word-tile-workbench';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useThemeLayout } from '@pkgs/ui-root-client-ts/theme-context';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, createUniqueId, Show } from 'solid-js';
import type { LexiconState } from './use-word-tiles-lexicon';
import {
  assignBlank,
  type Candidate,
  candidateProposal,
  dropTile,
  moveDraftTile,
  newCandidate,
  pressCell,
  pressChangesCandidate,
  pressTile,
  swapRackTiles,
} from './word-tiles-candidate';
import {
  COLUMN_LABELS,
  createDraftCells,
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
import { RelayStatus } from './word-tiles-relay-status';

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

function createPuzzleFrame(props: PuzzleBoardProps) {
  const relay = createMemo(() => {
    if (!props.puzzle.nextRacks || props.lexicon.status !== 'ready')
      return null;
    const result = replayRelay(props.puzzle, props.state);
    return result.valid ? result.value : null;
  });
  const current = createMemo(() => {
    const run = relay();
    return run
      ? {
          ...props.puzzle,
          board: run.board,
          rack: run.racks[run.moves.length] ?? '',
        }
      : props.puzzle;
  });
  return { relay, current };
}

function createPuzzleBoard(props: PuzzleBoardProps) {
  const look = useWordTilesLook();
  const { relay, current } = createPuzzleFrame(props);
  const ids = createMemo(() => rackTileIds(current().rack));
  const hand = () => ids().join(',');
  const base = () => encodePosition(framePosition(current()));
  const [candidate, setCandidate] = createSignal<Candidate>(() => {
    void props.state;
    return newCandidate(base(), hand());
  });
  const preview = createMemo(() =>
    previewCandidate(framePosition(current()), candidate(), props.lexicon)
  );
  const progress = () => puzzleProgress(props.state);
  const target = () => props.puzzle.target;
  const complete = () =>
    props.puzzle.nextRacks
      ? Boolean(relay()?.finished && (relay()?.total ?? 0) >= target())
      : (progress().score ?? 0) >= target();
  const finished = () => relay()?.finished ?? complete();
  const editable = () =>
    !props.disabled &&
    !finished() &&
    (!props.puzzle.nextRacks || relay() !== null);
  const shownPosition = createMemo(() => {
    const position = framePosition(current());
    if (props.puzzle.nextRacks || !complete()) return position;
    const board = position.board.split('');
    for (const tile of placementOf(props.puzzle, progress().played ?? '') ?? [])
      board[tile.cell] = tile.blank ? tile.letter.toLowerCase() : tile.letter;
    return { ...position, board: board.join('') };
  });
  const cells = createDraftCells(shownPosition, candidate, editable, () => {
    const last = relay()?.moves.at(-1);
    return last && look.showLastMove()
      ? formatAction({ kind: 'place', placed: last.placed, end: null })
      : null;
  });
  const tiles = createMemo(() => rackTiles(candidate(), editable()));
  const submit = () => {
    const proposal = candidateProposal(candidate());
    const action = proposal === null ? null : puzzleAction(proposal, ids());
    if (action !== null) props.onAction(action);
  };
  return {
    relay,
    finished,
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
              swap: (id, other) =>
                props.state.setCandidate((c) =>
                  swapRackTiles(c, Number(id), Number(other))
                ),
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
      <StackVertical grow>
        <Button
          title={t`Play word`}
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
          relay={props.state.relay()}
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

type PuzzleSurfaceProps = {
  state: PuzzleBoardState;
  boardId: string;
  lexicon: LexiconState;
};

function PuzzleBoardSurface(props: PuzzleSurfaceProps): JSX.Element {
  const look = useWordTilesLook();
  const layout = useThemeLayout();
  return (
    <WordTileWorkspace
      board={
        <StackVertical
          paddingX={layout.breakpoint() === 'tablet' ? 'lg' : undefined}
        >
          <WordTileBoard
            dropBoardId={props.state.editable() ? props.boardId : undefined}
            onMoveTile={(source, to) => {
              if (props.state.editable())
                props.state.setCandidate((c) => moveDraftTile(c, source, to));
            }}
            readOnly={!props.state.editable()}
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
        <Show when={!props.state.finished()}>
          <WordTilesInset>
            <PuzzleRack state={props.state} boardId={props.boardId} />
          </WordTilesInset>
        </Show>
      }
      actions={
        <Show when={!props.state.finished()}>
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
          <Show
            when={props.puzzle.nextRacks}
            fallback={
              <WordTilesPuzzleStatus
                target={target()}
                score={progress().score}
                complete={complete()}
                disabled={props.disabled}
                lexicon={props.lexicon}
                onReturnToLibrary={props.onReturnToLibrary}
                onRetryLexicon={props.onRetryLexicon}
              />
            }
          >
            <RelayStatus
              run={state.relay()}
              target={target()}
              disabled={props.disabled}
              lexicon={props.lexicon}
              onRetryLexicon={props.onRetryLexicon}
              onReturnToLibrary={props.onReturnToLibrary}
              onUndo={() => props.onAction('rewind')}
            />
          </Show>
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
 * A Word Tiles challenge showing the target, the last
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
        return read.valid && withinInventory(read.value) ? read.value : null;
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
