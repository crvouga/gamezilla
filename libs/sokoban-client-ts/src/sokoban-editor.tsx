import type { PuzzleEditorProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import { sokobanCorrections } from '@libs/sokoban-shared-ts/sokoban-definition';
import {
  type SokobanBoard,
  sameCell,
  squareName,
} from '@libs/sokoban-shared-ts/sokoban-types';
import {
  CellGridBoard,
  type CellGridCell,
} from '@pkgs/game-board-ui-client-ts/cell-grid-board';
import {
  CellGridPalette,
  type CellGridPaletteItem,
} from '@pkgs/game-board-ui-client-ts/cell-grid-palette';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { warehouseArt } from '@pkgs/sokoban-board-client-ts/piece';
import {
  WarehouseCanvas,
  WarehouseWorkshop,
} from '@pkgs/sokoban-board-client-ts/workshop';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EditorWorkbench } from '@pkgs/ui-root-client-ts/editor-workbench';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import { cellOf, squareLabel } from './sokoban-board-view';
import { SokobanSizeControls } from './sokoban-size-controls';
import {
  SOKOBAN_TOOLS,
  type SokobanTool,
  useSokobanEditor,
} from './use-sokoban-editor';
import { useSokobanWords } from './use-sokoban-words';

type Editor = ReturnType<typeof useSokobanEditor>;

function pieceOf(
  board: SokobanBoard,
  index: number
): Pick<CellGridCell, 'art' | 'glyph' | 'identity'> {
  const cell = cellOf(board, index);
  const square = board.squares[index];
  if (board.worker !== null && sameCell(board.worker, cell))
    return { art: warehouseArt.actor, glyph: '☻', identity: 'three' };
  if (board.crates.some((crate) => sameCell(crate, cell)))
    return square === 'goal'
      ? { art: warehouseArt.settled, glyph: '▣', identity: 'two' }
      : { art: warehouseArt.object, glyph: '▢', identity: 'one' };
  if (square === 'goal')
    return { glyph: '', art: warehouseArt.goal, identity: 'four' };
  return { glyph: square === 'outside' ? '·' : '', identity: undefined };
}

const SWATCHES: Readonly<
  Record<SokobanTool, Omit<CellGridPaletteItem<SokobanTool>, 'key' | 'label'>>
> = {
  wall: { tone: 'occupied' },
  floor: { tone: 'open' },
  goal: { tone: 'open', art: warehouseArt.goal, identity: 'four' },
  outside: { tone: 'quiet', glyph: '·' },
  worker: {
    tone: 'open',
    art: warehouseArt.actor,
    glyph: '☻',
    identity: 'three',
  },
  crate: {
    tone: 'open',
    art: warehouseArt.object,
    glyph: '▢',
    identity: 'one',
  },
  'remove-crate': { tone: 'open', glyph: '−', identity: 'one' },
  erase: { tone: 'open', glyph: '✕' },
};

function ToolPalette(props: { editor: Editor; disabled: boolean }) {
  const { t } = useLingui();
  const names = (): Readonly<Record<SokobanTool, string>> => ({
    wall: t`Wall`,
    floor: t`Floor`,
    goal: t`Goal`,
    outside: t`Outside`,
    worker: t`Worker`,
    crate: t`Crate`,
    'remove-crate': t`Lift crate`,
    erase: t`Erase`,
  });
  return (
    <CellGridPalette
      label={t`Tool`}
      boardTheme="sokoban"
      items={SOKOBAN_TOOLS.map((tool) => ({
        key: tool,
        label: names()[tool],
        testid: `sokoban-tool-${tool}`,
        ...SWATCHES[tool],
      }))}
      selected={props.editor.tool()}
      onSelect={(tool) => props.editor.setTool(tool)}
      disabled={props.disabled}
      dataSet={{ testid: 'sokoban-tools' }}
    />
  );
}

function Feedback(props: { editor: Editor; board: SokobanBoard }) {
  const { t } = useLingui();
  const words = useSokobanWords();
  const corrections = createMemo(() => sokobanCorrections(props.board));
  const removed = () =>
    props.editor
      .removed()
      .map((entry) => `${entry.kind} ${squareName(entry.cell)}`);
  return (
    <>
      <Show when={props.editor.refusal()}>
        {(refused) => (
          <Notice
            tone="warning"
            dataSet={{ testid: 'sokoban-edit-refusal', code: refused().code }}
          >
            {words.refusal(refused().code, refused().message)}
          </Notice>
        )}
      </Show>
      <Show when={removed().length > 0}>
        <Notice
          dataSet={{ testid: 'sokoban-removed', removed: removed().join(',') }}
        >
          {t`The smaller board removed: ${removed().join(', ')}.`}
        </Notice>
      </Show>
      <Show
        when={corrections().length > 0}
        fallback={
          <Notice dataSet={{ testid: 'sokoban-ready' }}>
            <Trans>Nothing to correct. Playtest the board to prove it.</Trans>
          </Notice>
        }
      >
        <Notice tone="warning" dataSet={{ testid: 'sokoban-corrections' }}>
          <StackVertical gap="xs">
            <For each={corrections()}>
              {(issue) => (
                <P dataSet={{ testid: `sokoban-correction-${issue.code}` }}>
                  {words.refusal(issue.code, issue.message)}
                </P>
              )}
            </For>
          </StackVertical>
        </Notice>
      </Show>
    </>
  );
}

function Board(props: {
  editor: Editor;
  board: SokobanBoard;
  disabled: boolean;
}) {
  const { t } = useLingui();
  const words = useSokobanWords();
  const columns = () =>
    Array.from({ length: props.board.width }, (_, x) =>
      String.fromCharCode(65 + x)
    );
  const rows = () =>
    Array.from({ length: props.board.height }, (_, y) => String(y + 1));
  const cells = createMemo((): readonly CellGridCell[] =>
    props.board.squares.map((square, index) => ({
      id: squareName(cellOf(props.board, index)),
      ...pieceOf(props.board, index),
      label: squareLabel(props.board, props.board, index, words),
      tone:
        square === 'wall'
          ? 'occupied'
          : square === 'outside'
            ? 'quiet'
            : 'open',
      enabled: !props.disabled,
    }))
  );
  return (
    <WarehouseCanvas>
      <CellGridBoard
        boardTheme="sokoban"
        fill
        label={t`Sokoban board being built`}
        testId="sokoban-editor-board"
        cellTestId={(id) => `sokoban-square-${id}`}
        columnLabels={columns()}
        rowLabels={rows()}
        cells={cells()}
        onActivate={props.editor.edit}
      />
    </WarehouseCanvas>
  );
}

function UnreadableDraft(props: {
  onChooseCopy: (() => void) | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="sm" align="start">
      <Notice tone="error">
        <Trans>
          This draft cannot be opened. Choose an earlier saved copy to keep
          editing.
        </Trans>
      </Notice>
      <Show when={props.onChooseCopy}>
        {(choose) => (
          <Button
            title={t`Choose a saved copy`}
            intent="neutral"
            variant="outline"
            onClick={() => choose()()}
            dataSet={{ testid: 'sokoban-editor-choose-copy' }}
          />
        )}
      </Show>
    </StackVertical>
  );
}

/** The shared builder owns saving, undo, validation, playtesting and publication. */
export function SokobanEditor(props: PuzzleEditorProps): JSX.Element {
  const editor = useSokobanEditor(props);
  return (
    <Show
      when={editor.board()}
      fallback={<UnreadableDraft onChooseCopy={props.onChooseCopy} />}
    >
      {(board) => (
        <WarehouseWorkshop>
          <EditorWorkbench
            tools={<ToolPalette editor={editor} disabled={props.disabled} />}
            canvas={
              <Board
                editor={editor}
                board={board()}
                disabled={props.disabled}
              />
            }
            notes={
              <>
                <SokobanSizeControls
                  board={board()}
                  disabled={props.disabled}
                  onResize={editor.resize}
                />
                <Feedback editor={editor} board={board()} />
                <VisuallyHidden>
                  <Trans>
                    Choose a tool, then a square. Walls and outside squares
                    remove any piece on them; erasing makes plain floor.
                  </Trans>
                </VisuallyHidden>
              </>
            }
          />
        </WarehouseWorkshop>
      )}
    </Show>
  );
}
