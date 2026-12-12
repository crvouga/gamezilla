import {
  type ProposedTile,
  parseAction,
} from '@libs/word-tiles-shared-ts/word-tiles-action';
import {
  BOARD_SIZE,
  bonusSquareAt,
  CELL_COUNT,
  CENTER_CELL,
  cellName,
} from '@libs/word-tiles-shared-ts/word-tiles-board';
import {
  EMPTY_BOARD,
  type WordTilesPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import {
  letterPoints,
  tileOf,
  tileSymbol,
} from '@libs/word-tiles-shared-ts/word-tiles-tiles';
import { t } from '@lingui/core/macro';
import type { TileRackTile } from '@pkgs/game-board-ui-client-ts/tile-rack';
import type {
  WordTileBoardCell,
  WordTileSquare,
} from '@pkgs/game-board-ui-client-ts/word-tile-board';
import { createMemo } from 'solid-js';
import type { Candidate } from './word-tiles-candidate';

export const COLUMN_LABELS = 'abcdefghijklmno'.split('');
export const ROW_LABELS = Array.from({ length: BOARD_SIZE }, (_, n) =>
  String(n + 1)
);

export function squareText(square: WordTileSquare): string {
  return { DL: t`2L`, TL: t`3L`, DW: t`2W`, TW: t`3W`, start: '★' }[square];
}

function squareName(square: WordTileSquare): string {
  return {
    DL: t`double letter`,
    TL: t`triple letter`,
    DW: t`double word`,
    TW: t`triple word`,
    start: t`start, double word`,
  }[square];
}

function squareTitle(square: WordTileSquare): string {
  return {
    DL: t`Double letter`,
    TL: t`Triple letter`,
    DW: t`Double word`,
    TW: t`Triple word`,
    start: t`Start · Double word`,
  }[square];
}

function squareOf(cell: number): WordTileSquare | null {
  if (cell === CENTER_CELL) return 'start';
  return bonusSquareAt(cell);
}

type Shown = { readonly letter: string; readonly blank: boolean } | null;

function tileValue(shown: NonNullable<Shown>): number {
  return shown.blank ? 0 : letterPoints(shown.letter);
}

function cellLabel(
  cell: number,
  shown: Shown,
  state: WordTileBoardCell['state']
): string {
  const name = cellName(cell);
  const square = squareOf(cell);
  if (shown === null)
    return square === null
      ? t`${name}, empty`
      : `${squareText(square)}, ${t`${name}, ${squareName(square)}, empty`}`;
  const points = tileValue(shown);
  const letter = shown.letter;
  const kind =
    state === 'tentative'
      ? shown.blank
        ? t`your tentative blank as ${letter}`
        : t`your tentative tile`
      : shown.blank
        ? t`blank played as ${letter}`
        : t`committed`;
  return [`${letter} ${points}`, name, kind, state === 'recent' && t`last move`]
    .filter(Boolean)
    .join(', ');
}

function cellDetail(
  cell: number,
  shown: Shown,
  state: WordTileBoardCell['state']
): string {
  const name = cellName(cell);
  const square = squareOf(cell);
  if (shown === null)
    return square === null ? name : `${name} · ${squareTitle(square)}`;
  const tile = `${name} · ${shown.letter} ${tileValue(shown)}`;
  if (state === 'tentative') return `${tile} · ${t`Not played yet`}`;
  return shown.blank ? `${tile} · ${t`Blank`}` : tile;
}

export function boardCells(
  position: WordTilesPosition,
  candidate: Pick<Candidate, 'placed'>,
  editable: boolean,
  lastAction?: string | null
): readonly WordTileBoardCell[] {
  const action = lastAction ? parseAction(lastAction) : null;
  const recent = new Set(
    action?.kind === 'place' ? action.placed.map((tile) => tile.cell) : []
  );
  const view = { position, editable };
  return Array.from({ length: CELL_COUNT }, (_, cell) =>
    boardCell(
      view,
      cell,
      recent.has(cell),
      candidate.placed.find((p) => p.cell === cell)
    )
  );
}

export function createDraftCells(
  position: () => WordTilesPosition,
  candidate: () => Candidate,
  editable: () => boolean,
  lastAction?: () => string | null | undefined
) {
  const placed = createMemo(() => candidate().placed);
  const empty = createMemo(() => {
    const view = { position: { board: EMPTY_BOARD }, editable: editable() };
    return Array.from({ length: CELL_COUNT }, (_, index) =>
      boardCell(view, index, false)
    );
  });
  const base = createMemo(() => {
    const view = { position: position(), editable: editable() };
    const action = parseAction(lastAction?.() ?? '');
    const recent = new Set(
      action?.kind === 'place' ? action.placed.map((tile) => tile.cell) : []
    );
    return empty().map((cell, i) =>
      view.position.board[i] === '.' ? cell : boardCell(view, i, recent.has(i))
    );
  });
  return createMemo(() => {
    const tiles = placed();
    if (!tiles.length) return base();
    const cells = base().slice();
    for (const tile of tiles) {
      if (cells[tile.cell]?.state === 'empty')
        cells[tile.cell] = boardCell(
          { position: position(), editable: editable() },
          tile.cell,
          false,
          tile
        );
    }
    return cells;
  });
}

function shownOf(
  committed: string,
  tentative: ProposedTile | undefined
): Shown {
  if (committed !== '.')
    return {
      letter: committed.toUpperCase(),
      blank: committed !== committed.toUpperCase(),
    };
  if (tentative === undefined) return null;
  return {
    letter: tentative.assigned ?? tileSymbol(tentative.tile),
    blank: tentative.assigned !== null,
  };
}

function stateOf(
  committed: string,
  tentative: ProposedTile | undefined,
  recent: boolean
): WordTileBoardCell['state'] {
  if (committed !== '.') return recent ? 'recent' : 'committed';
  return tentative !== undefined ? 'tentative' : 'empty';
}

function boardCell(
  view: { position: Pick<WordTilesPosition, 'board'>; editable: boolean },
  cell: number,
  recent: boolean,
  tentative?: ProposedTile
): WordTileBoardCell {
  const committed = view.position.board[cell] ?? '.';
  const shown = shownOf(committed, tentative);
  const state = stateOf(committed, tentative, recent);
  return {
    id: cellName(cell),
    letter: shown?.letter ?? '',
    points: shown === null ? null : tileValue(shown),
    square: squareOf(cell),
    state,
    label: cellLabel(cell, shown, state),
    detail: cellDetail(cell, shown, state),
    enabled: view.editable && committed === '.',
  };
}

export function rackTiles(
  candidate: Candidate,
  editable: boolean
): readonly TileRackTile[] {
  return candidate.order.flatMap((id) => {
    const tile = tileOf(id);
    if (tile === null) return [];
    const placed = candidate.placed.some((p) => p.tile === id);
    const selected =
      candidate.exchange?.includes(id) ?? candidate.selected === id;
    const letter = tile.symbol === '?' ? '' : tile.symbol;
    const points = tile.points;
    const name = letter === '' ? t`Blank` : letter;
    const state = placed
      ? t`return this tile from the board`
      : selected
        ? t`selected`
        : '';
    return [
      {
        id: String(id),
        letter,
        points,
        selected,
        placed,
        label: `${name}, ${t`${points} points`}${state === '' ? '' : `, ${state}`}`,
        enabled: editable,
      },
    ];
  });
}
