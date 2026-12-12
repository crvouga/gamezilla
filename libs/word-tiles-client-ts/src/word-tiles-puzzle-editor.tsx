import type { PuzzleEditorProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import {
  cellName,
  parseCell,
} from '@libs/word-tiles-shared-ts/word-tiles-board';
import { DEFAULT_LEXICON_KEY } from '@libs/word-tiles-shared-ts/word-tiles-lexicon';
import { newPosition } from '@libs/word-tiles-shared-ts/word-tiles-position';
import {
  encodePuzzle,
  readPuzzle,
  type WordTilesPuzzle,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import { t } from '@lingui/core/macro';
import { WordTileBoard } from '@pkgs/game-board-ui-client-ts/word-tile-board';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EditorWorkbench } from '@pkgs/ui-root-client-ts/editor-workbench';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show } from 'solid-js';
import { useWordTilesLexicon } from './use-word-tiles-lexicon';
import { newCandidate } from './word-tiles-candidate';
import {
  boardCells,
  COLUMN_LABELS,
  ROW_LABELS,
  squareText,
} from './word-tiles-cells';

type Brush = { readonly letter: string; readonly blank: boolean } | null;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

function brushOptions() {
  return [
    { value: 'clear', label: t`Clear a square` },
    ...LETTERS.map((letter) => ({ value: letter, label: letter })),
    ...LETTERS.map((letter) => ({
      value: letter.toLowerCase(),
      label: t`Blank as ${letter}`,
    })),
  ];
}

function painted(board: string, cell: number, brush: Brush): string {
  const cells = board.split('');
  cells[cell] =
    brush === null
      ? '.'
      : brush.blank
        ? brush.letter.toLowerCase()
        : brush.letter;
  return cells.join('');
}

function Fields(props: {
  puzzle: WordTilesPuzzle;
  disabled: boolean;
  onChange: (next: WordTilesPuzzle) => void;
}): JSX.Element {
  return (
    <>
      <TextInput
        label={t`Rack (up to seven letters, ? for a blank)`}
        value={props.puzzle.rack}
        disabled={props.disabled}
        dataSet={{ testid: 'word-tiles-editor-rack' }}
        onChangeText={(text) =>
          props.onChange({
            ...props.puzzle,
            rack: text
              .toUpperCase()
              .replace(/[^A-Z?]/g, '')
              .slice(0, 7),
          })
        }
      />
      <TextInput
        type="number"
        label={t`Target points`}
        value={String(props.puzzle.target)}
        disabled={props.disabled}
        dataSet={{ testid: 'word-tiles-editor-target' }}
        onChangeText={(text) =>
          props.onChange({ ...props.puzzle, target: Number(text) || 0 })
        }
      />
    </>
  );
}

function UnreadableDraft(props: {
  onChooseCopy: (() => void) | undefined;
}): JSX.Element {
  return (
    <StackVertical gap="sm" align="start">
      <Notice tone="error">
        {t`This draft cannot be opened. Choose an earlier saved copy to keep editing.`}
      </Notice>
      <Show when={props.onChooseCopy}>
        {(choose) => (
          <Button
            title={t`Choose a saved copy`}
            intent="neutral"
            variant="outline"
            onClick={() => choose()()}
            dataSet={{ testid: 'word-tiles-editor-choose-copy' }}
          />
        )}
      </Show>
    </StackVertical>
  );
}

function brushFor(value: string): Brush {
  if (value === 'clear') return null;
  return { letter: value.toUpperCase(), blank: value !== value.toUpperCase() };
}

function paintedPuzzle(
  puzzle: WordTilesPuzzle,
  id: string,
  brush: Brush
): WordTilesPuzzle | null {
  const cell = parseCell(id);
  if (cell === null) return null;
  return { ...puzzle, board: painted(puzzle.board, cell, brush) };
}

function editorCells(puzzle: WordTilesPuzzle, disabled: boolean) {
  const frame = { ...newPosition(2, puzzle.lexicon), board: puzzle.board };
  return boardCells(frame, newCandidate('', null), false).map((cell) => ({
    ...cell,
    enabled: !disabled,
  }));
}

type EditorContentProps = {
  readonly puzzle: WordTilesPuzzle;
  readonly disabled: boolean;
  readonly brush: string;
  readonly onBrushChange: (value: string) => void;
  readonly onChange: (next: WordTilesPuzzle) => void;
};

function EditorContent(props: EditorContentProps): JSX.Element {
  const cells = createMemo(() => editorCells(props.puzzle, props.disabled));
  return (
    <EditorWorkbench
      tools={
        <Select
          label={t`Square tool`}
          options={brushOptions()}
          value={props.brush}
          disabled={props.disabled}
          onValueChange={(value) => props.onBrushChange(value)}
          dataSet={{ testid: 'word-tiles-editor-brush' }}
        />
      }
      canvas={
        <WordTileBoard
          label={t`Puzzle board to edit, fifteen columns and fifteen rows`}
          testId="word-tiles-editor"
          columnLabels={COLUMN_LABELS}
          rowLabels={ROW_LABELS}
          cells={cells()}
          squareText={squareText}
          onActivate={(id) => {
            const next = paintedPuzzle(props.puzzle, id, brushFor(props.brush));
            if (next !== null) props.onChange(next);
          }}
        />
      }
      notes={
        <StackVertical gap="md">
          <Fields
            puzzle={props.puzzle}
            disabled={props.disabled}
            onChange={props.onChange}
          />
          <P variant="caption" tone="secondary">
            {t`Board tiles must join up through the centre square ${cellName(112)} and spell words from the list.`}
          </P>
        </StackVertical>
      }
    />
  );
}

/** The game's own builder tools, loading the word list board words are checked against. */
export function WordTilesPuzzleEditor(props: PuzzleEditorProps): JSX.Element {
  useWordTilesLexicon(() => DEFAULT_LEXICON_KEY);
  return <WordTilesPuzzleEditorView {...props} />;
}

/**
 * The game's own builder tools, presentational: the rack, the target, the
 * square tool and the board it paints. The shared builder owns saving,
 * history, validation and publication.
 */
export function WordTilesPuzzleEditorView(
  props: PuzzleEditorProps
): JSX.Element {
  const puzzle = createMemo(() => readPuzzle(props.definition));
  const [brush, setBrush] = createSignal('clear');
  const change = (next: WordTilesPuzzle) => props.onChange(encodePuzzle(next));
  const valid = createMemo(() => {
    const read = puzzle();
    return read.valid ? read.value : null;
  });
  return (
    <Show
      when={valid()}
      fallback={<UnreadableDraft onChooseCopy={props.onChooseCopy} />}
    >
      {(read) => (
        <EditorContent
          puzzle={read()}
          disabled={props.disabled}
          brush={brush()}
          onBrushChange={(value) => setBrush(value)}
          onChange={change}
        />
      )}
    </Show>
  );
}
