import {
  COLUMNS,
  type ConnectFour,
  decodeConnectFour,
  landingCell,
  ROWS,
} from '@libs/connect-four-shared-ts/connect-four';
import { t } from '@lingui/core/macro';
import { DiscDropBoard } from '@pkgs/game-board-ui-client-ts/disc-drop-board';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal } from 'solid-js';
import {
  animateDrops,
  confirmDrop,
  markLastDisc,
} from './connect-four-preferences';

function boardPrompt(
  finished: boolean,
  interactive: boolean,
  drawToAnswer: boolean,
  confirming: boolean
): string {
  if (finished || !interactive) return '';
  if (confirming) return t`Pick a column, then select it again to drop`;
  return drawToAnswer
    ? t`Drop a disc to decline and play on`
    : t`Pick a column to drop your disc`;
}

function previewPromptText(
  column: number,
  confirming: boolean,
  chosen: number | null
): string {
  if (!confirming) return t`Drop in column ${column + 1}`;
  return chosen === column
    ? t`Select column ${column + 1} again to drop`
    : t`Choose column ${column + 1}`;
}

function keyboardHelpText(playable: boolean): string {
  return playable
    ? t`Left/Right to choose · Enter or Space drops`
    : t`Left/Right to inspect columns`;
}

function cellLabelText(
  game: ConnectFour,
  column: number,
  row: number,
  disc: number
): string {
  const identity =
    disc === 1 ? t`Red circle` : disc === 2 ? t`Yellow diamond` : t`Empty`;
  return game.winning.includes(row * 7 + column)
    ? t`Column ${column + 1}, row ${row + 1}: ${identity}, winning disc`
    : t`Column ${column + 1}, row ${row + 1}: ${identity}`;
}

function columnLabelText(
  column: number,
  occupied: number,
  full: boolean,
  action: 'drop' | 'choose' | 'confirm' | null
): string {
  if (full) return t`Column ${column + 1}, full`;
  if (action === 'drop')
    return t`Drop in column ${column + 1}, ${occupied} of 6 occupied`;
  if (action === 'choose')
    return t`Choose column ${column + 1}, ${occupied} of 6 occupied`;
  if (action === 'confirm')
    return t`Drop in column ${column + 1} to confirm, ${occupied} of 6 occupied`;
  return t`Column ${column + 1}, ${occupied} of 6 occupied`;
}

function lastCellOf(position: ConnectFour): number | undefined {
  const column = position.moves.at(-1);
  if (column === undefined) return undefined;
  const next = landingCell(position, column) ?? ROWS * COLUMNS + column;
  return next - COLUMNS;
}

function createColumnChoice(
  position: () => string,
  confirming: () => boolean,
  interactive: () => boolean,
  onDrop: (column: number) => void
) {
  const [pick, setPick] = createSignal<{
    position: string;
    column: number;
  } | null>(null);
  const chosen = (): number | null => {
    const held = pick();
    return held !== null &&
      held.position === position() &&
      confirming() &&
      interactive()
      ? held.column
      : null;
  };
  const drop = (column: number): void => {
    if (confirming() && chosen() !== column) {
      setPick({ position: position(), column });
      return;
    }
    setPick(null);
    onDrop(column);
  };
  return { chosen, drop };
}

type BoardProps = {
  position: string;
  interactive: boolean;
  drawToAnswer?: boolean;
  suggested?: string | null | undefined;
  testId: string;
  onDrop: (column: number) => void;
};

function createConnectFourView(props: BoardProps) {
  const confirming = confirmDrop.use();
  const game = createMemo(() => decodeConnectFour(props.position));
  const playable = () => props.interactive && game().result === 0;
  const choice = createColumnChoice(
    () => props.position,
    confirming,
    playable,
    (column) => props.onDrop(column)
  );
  const action = (column: number) => {
    if (choice.chosen() === column) return 'confirm';
    if (!playable()) return null;
    return confirming() ? 'choose' : 'drop';
  };
  const columnLabel = (column: number, occupied: number, full: boolean) => {
    const label = columnLabelText(column, occupied, full, action(column));
    return props.suggested === String(column)
      ? t`Suggested move. ${label}`
      : label;
  };
  return { confirming, game, playable, choice, columnLabel };
}

export function ConnectFourBoard(props: BoardProps): JSX.Element {
  const lastDisc = markLastDisc.use();
  const animated = animateDrops.use();
  const view = createConnectFourView(props);
  const { game, choice } = view;
  const lastCell = createMemo(() => lastCellOf(game()));
  return (
    <DiscDropBoard
      testId={props.testId}
      columnTestId={(column) => `${props.testId}-column-${column + 1}`}
      cells={game().board}
      columns={COLUMNS}
      rows={ROWS}
      active={game().turn}
      winning={game().winning}
      lastCell={lastDisc() ? lastCell() : undefined}
      chosen={
        choice.chosen() ?? (props.suggested ? Number(props.suggested) : null)
      }
      animated={animated()}
      interactive={view.playable()}
      finished={game().result !== 0}
      label={t`Connect Four board, seven columns and six rows`}
      prompt={boardPrompt(
        game().result !== 0,
        props.interactive,
        props.drawToAnswer === true,
        view.confirming()
      )}
      previewPrompt={(column) =>
        previewPromptText(column, view.confirming(), choice.chosen())
      }
      fullColumnPrompt={(column) =>
        t`Column ${column + 1} is full. Choose another column.`
      }
      inspection={{
        enlarge: t`Inspect board (I)`,
        fit: t`Fit board (Esc)`,
        guidance: t`Drag to pan · Tap to fit`,
        help: t`Pinch, scroll or hold an empty socket to zoom. Hold a disc to focus its side. I toggles zoom. R and Y focus Red and Yellow.`,
        columnLabel: (column, occupied, full) =>
          full
            ? t`Column ${column + 1}, full`
            : t`Column ${column + 1}, ${occupied} of 6 occupied`,
      }}
      keyboardHelp={keyboardHelpText(view.playable())}
      cellLabel={(column, row, disc) =>
        cellLabelText(game(), column, row, disc)
      }
      columnLabel={view.columnLabel}
      onDrop={choice.drop}
    />
  );
}
