import {
  indexFromSquare,
  isSquare,
} from '@pkgs/chess-board-core-shared-ts/geometry';
import { chessBoardLayerTestId } from '@pkgs/chess-board-core-shared-ts/probe';
import type {
  BoardOrientation,
  CellHighlight,
  Move,
  Position,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';
import {
  BOARD_UNITS,
  BOARD_VIEW_BOX,
  CELL_UNITS,
  cellTransform,
} from '@pkgs/chess-board-root-shared-ts/board-units';
import { bumpChessBoardRender } from '@pkgs/chess-board-root-shared-ts/render-counts';
import type { JSX } from '@solidjs/web';
import { type Accessor, createMemo, For, Show } from 'solid-js';
import styles from '../chess-board/chess-board.module.css';
import { HtmlPaintToken } from '../paint-token/index';

import marks from './move-marks.module.css';

export type SquareWashKind = 'selected' | 'check' | 'premove' | 'last-move';

export type SquareWashInput = {
  readonly lastMove: Pick<Move, 'from' | 'to'> | null;
  readonly selected: Square | null;
  readonly checkSquare: Square | null;
  readonly highlightLastMove: boolean;
  readonly premoveSquares: readonly Square[];
};

export function squareWashes(input: SquareWashInput): readonly string[] {
  const washes = new Map<Square, SquareWashKind>();
  const put = (square: Square | null, kind: SquareWashKind): void => {
    if (square !== null && !washes.has(square)) washes.set(square, kind);
  };
  put(input.selected, 'selected');
  put(input.checkSquare, 'check');
  for (const square of input.premoveSquares) put(square, 'premove');
  if (input.highlightLastMove && input.lastMove !== null) {
    put(input.lastMove.from, 'last-move');
    put(input.lastMove.to, 'last-move');
  }
  return [...washes].map(([square, kind]) => `${kind}@${square}`);
}

export type ChessBoardSquaresProps = {
  readonly boardTestId: string;
  readonly orientation: Accessor<BoardOrientation>;
  readonly position: Accessor<Position>;
  readonly lastArrival: Accessor<Square | undefined>;
  readonly washes: Accessor<readonly string[]>;
  readonly legalTargets: Accessor<readonly Square[]>;
  readonly captureTargets: Accessor<readonly Square[]>;
  readonly cellHighlights: Accessor<
    Partial<Record<Square, CellHighlight>> | undefined
  >;
  readonly showCoordinates: Accessor<boolean>;
  /** The board's drawn width, which sizes its coordinate labels. */
  readonly boardPx: Accessor<number>;
  readonly highlightLegalMoves: Accessor<boolean>;
  readonly setHover: (el: HTMLElement) => void;
};

function splitKey(key: string): { kind: string; square: Square } {
  const at = key.indexOf('@');
  const square = key.slice(at + 1);
  if (!isSquare(square)) throw new RangeError(`Key ${key} names no square`);
  return { kind: key.slice(0, at), square };
}

const WASH_KINDS: readonly SquareWashKind[] = [
  'selected',
  'check',
  'premove',
  'last-move',
];

function parseWashKey(key: string): {
  kind: SquareWashKind;
  square: Square;
} {
  const { kind, square } = splitKey(key);
  const washKind = WASH_KINDS.find((known) => known === kind);
  if (washKind === undefined) throw new RangeError(`Key ${key} names no wash`);
  return { kind: washKind, square };
}

function Wash(props: {
  readonly washKey: string;
  readonly lastArrival: Accessor<Square | undefined>;
  readonly orientation: Accessor<BoardOrientation>;
}): JSX.Element {
  const wash = () => parseWashKey(props.washKey);
  return (
    <div
      class={`${styles['cell']} ${styles['wash']} ${marks['mark']}`}
      data-kind={wash().kind}
      data-arrival={props.lastArrival() === wash().square ? '' : undefined}
      style={{ transform: cellTransform(wash().square, props.orientation()) }}
    >
      <HtmlPaintToken kind={wash().kind} at={wash().square} />
    </div>
  );
}

function Hint(props: {
  readonly hintKey: string;
  readonly orientation: Accessor<BoardOrientation>;
}): JSX.Element {
  const hint = () => splitKey(props.hintKey);
  const ring = () => hint().kind === 'ring';
  return (
    <div
      class={`${styles['cell']} ${ring() ? styles['hintCapture'] : styles['hint']}`}
      style={{ transform: cellTransform(hint().square, props.orientation()) }}
    >
      <HtmlPaintToken kind={ring() ? 'ring' : 'dot'} at={hint().square} />
    </div>
  );
}

function CellHighlightBox(props: {
  readonly square: Square;
  readonly highlight: CellHighlight;
  readonly orientation: Accessor<BoardOrientation>;
}): JSX.Element {
  const ring = () => props.highlight.ring === true;
  const style = (): JSX.CSSProperties => {
    const opacity = props.highlight.opacity ?? (ring() ? 0.85 : 0.35);
    const base: JSX.CSSProperties = {
      transform: cellTransform(props.square, props.orientation()),
      opacity: String(opacity),
    };
    return { ...base, '--cell-highlight': props.highlight.color };
  };
  return (
    <div
      class={`${styles['cell']} ${styles['highlight']} ${ring() ? styles['highlightRing'] : styles['highlightFill']}`}
      style={style()}
    >
      <HtmlPaintToken
        kind="highlight"
        detail={ring() ? 'ring' : undefined}
        at={props.square}
      />
    </div>
  );
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

const LABEL_TARGET_PX = 11;
const LABEL_MAX_UNITS = 20;
const LABEL_MIN_UNITS = 12;

export function coordinateLabelUnits(boardPx: number): number {
  if (!(boardPx > 0)) return LABEL_MAX_UNITS;
  const units = (LABEL_TARGET_PX * BOARD_UNITS) / boardPx;
  return Math.round(
    Math.min(LABEL_MAX_UNITS, Math.max(LABEL_MIN_UNITS, units))
  );
}

function labelPlacement(size: number) {
  return {
    fileInset: 5,
    fileBaselineInset: 8,
    rankInset: 5,
    rankBaseline: Math.round(size * 1.12),
  };
}

function Coordinates(props: {
  readonly orientation: BoardOrientation;
  readonly boardPx: number;
}): JSX.Element {
  const white = () => props.orientation === 'white';
  const files = () => (white() ? [...FILES] : [...FILES].reverse());
  const ranks = () => (white() ? [...RANKS].reverse() : [...RANKS]);
  const size = () => coordinateLabelUnits(props.boardPx);
  const at = () => labelPlacement(size());
  const ink = (col: number, row: number) =>
    (col + row) % 2 === 0 ? 'on-light' : 'on-dark';
  return (
    <svg
      class={`${styles['layer']} ${styles['svgLayer']} ${styles['coords']}`}
      viewBox={BOARD_VIEW_BOX}
    >
      <For each={files()}>
        {(file, col) => (
          <text
            x={col() * CELL_UNITS + CELL_UNITS - at().fileInset}
            y={8 * CELL_UNITS - at().fileBaselineInset}
            data-ink={ink(col(), 7)}
            font-size={String(size())}
            text-anchor="end"
          >
            {file}
          </text>
        )}
      </For>
      <For each={ranks()}>
        {(rank, row) => (
          <text
            x={at().rankInset}
            y={row() * CELL_UNITS + at().rankBaseline}
            data-ink={ink(0, row())}
            font-size={String(size())}
          >
            {rank}
          </text>
        )}
      </For>
    </svg>
  );
}

/** Show coordinates, selection, check, premoves, the last move, legal destinations and custom square highlights. */
export function ChessBoardSquares(props: ChessBoardSquaresProps): JSX.Element {
  bumpChessBoardRender('squares');
  const hints = createMemo((): readonly string[] => {
    if (!props.highlightLegalMoves()) return [];
    const position = props.position();
    return props
      .legalTargets()
      .map((square) =>
        position[indexFromSquare(square)] === null &&
        !props.captureTargets().includes(square)
          ? `dot@${square}`
          : `ring@${square}`
      );
  });
  const highlights = createMemo(() =>
    Object.entries(props.cellHighlights() ?? {}).flatMap(([square, h]) =>
      isSquare(square) ? [{ square, highlight: h }] : []
    )
  );
  return (
    <div
      class={`${styles['layer']} ${styles['squares']}`}
      aria-hidden="true"
      data-testid={chessBoardLayerTestId(props.boardTestId, 'squares')}
    >
      <For each={[...props.washes()]}>
        {(key) => (
          <Wash
            washKey={key}
            orientation={props.orientation}
            lastArrival={props.lastArrival}
          />
        )}
      </For>
      <For each={highlights()}>
        {(h) => (
          <CellHighlightBox
            square={h.square}
            highlight={h.highlight}
            orientation={props.orientation}
          />
        )}
      </For>
      <For each={[...hints()]}>
        {(key) => <Hint hintKey={key} orientation={props.orientation} />}
      </For>
      <div
        ref={(el) => props.setHover(el)}
        class={`${styles['cell']} ${styles['hover']}`}
      />
      <Show when={props.showCoordinates()}>
        <Coordinates
          orientation={props.orientation()}
          boardPx={props.boardPx()}
        />
      </Show>
    </div>
  );
}
