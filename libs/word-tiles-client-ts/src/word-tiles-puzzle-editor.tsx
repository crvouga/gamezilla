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

type FieldsProps = {
  puzzle: WordTilesPuzzle;
  disabled: boolean;
  onChange: (next: WordTilesPuzzle) => void;
};

function RackField(props: {
  label: string;
  value: string;
  disabled: boolean;
  id: string;
  change: (rack: string) => void;
}) {
  const [draft, setDraft] = createSignal(() => props.value);
  return (
    <TextInput
      label={props.label}
      value={draft()}
      disabled={props.disabled}
      dataSet={{ testid: props.id }}
      onChangeText={(text) => {
        const rack = text
          .toUpperCase()
          .replace(/[^A-Z?]/g, '')
          .slice(0, 7);
        setDraft(rack);
        if (rack) props.change(rack);
      }}
      onBlur={() => setDraft(props.value)}
    />
  );
}

function Fields(props: FieldsProps): JSX.Element {
  const [points, setPoints] = createSignal(() => String(props.puzzle.target));
  return (
    <>
      <Button
        title={
          props.puzzle.nextRacks
            ? t`Switch to one move`
            : t`Create a three-rack relay`
        }
        intent="neutral"
        variant="outline"
        disabled={props.disabled}
        onClick={() =>
          props.onChange({
            ...props.puzzle,
            nextRacks: props.puzzle.nextRacks
              ? undefined
              : ['CATDOGS', 'MOPLUEY'],
          })
        }
      />
      <RackField
        label={t`Rack (up to seven letters, ? for a blank)`}
        id="word-tiles-editor-rack"
        value={props.puzzle.rack}
        disabled={props.disabled}
        change={(rack) => props.onChange({ ...props.puzzle, rack })}
      />
      <FutureRacks {...props} />
      <TextInput
        type="number"
        label={t`Target points`}
        value={points()}
        disabled={props.disabled}
        dataSet={{ testid: 'word-tiles-editor-target' }}
        onChangeText={(text) => {
          setPoints(text);
          const target = Number(text);
          if (Number.isInteger(target) && target > 0 && target <= 2000)
            props.onChange({ ...props.puzzle, target });
        }}
        onBlur={() => setPoints(String(props.puzzle.target))}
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

function FutureRacks(props: FieldsProps) {
  return (
    <Show when={props.puzzle.nextRacks}>
      {(racks) => (
        <>
          <RackField
            label={t`Second rack`}
            id="word-tiles-editor-second"
            value={racks()[0]}
            disabled={props.disabled}
            change={(rack) =>
              props.onChange({
                ...props.puzzle,
                nextRacks: [rack, racks()[1]],
              })
            }
          />
          <RackField
            label={t`Third rack`}
            id="word-tiles-editor-third"
            value={racks()[1]}
            disabled={props.disabled}
            change={(rack) =>
              props.onChange({
                ...props.puzzle,
                nextRacks: [racks()[0], rack],
              })
            }
          />
          <P variant="caption">{t`Play once per rack. Words stay on the board. All racks and board tiles share one bag. Reach the combined target in a playtest to publish.`}</P>
        </>
      )}
    </Show>
  );
}
