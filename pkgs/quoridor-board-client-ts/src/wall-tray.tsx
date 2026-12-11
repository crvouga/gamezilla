import type { JSX } from '@solidjs/web';
import { For, onCleanup } from 'solid-js';
import type { Point } from './board-camera';
import { wallSlotAtPoint } from './wall-at-point';
import './wall-tray.css';

export type WallOrientation = 'h' | 'v';

export type WallTrayPiece = {
  readonly orientation: WallOrientation;
  readonly label: string;
  readonly pressed: boolean;
};

export type WallTrayProps = {
  readonly testId: string;
  readonly label: string;
  readonly remaining: number;
  readonly enabled: boolean;
  readonly pieces: readonly WallTrayPiece[];
  onPick(orientation: WallOrientation): void;
  onWallPreview(wall: string | null): void;
  onWall(wall: string): void;
};

type Carry = {
  readonly pointer: number;
  readonly origin: Point;
  readonly orientation: WallOrientation;
  readonly piece: HTMLElement;
  readonly board: HTMLElement | null;
  face: HTMLElement | null;
  moved: boolean;
  wall: string | null;
};

const CARRY_THRESHOLD = 8;
const BOARD_SEARCH_DEPTH = 12;
const point = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });

function boardNear(from: HTMLElement): HTMLElement | null {
  let node = from.parentElement;
  for (let depth = 0; node && depth < BOARD_SEARCH_DEPTH; depth++) {
    const board = node.querySelector<HTMLElement>(
      '[data-quoridor-surface] [data-board-theme="quoridor"]'
    );
    if (board) return board;
    node = node.parentElement;
  }
  return null;
}

function cellPitch(board: HTMLElement | null): number {
  const first = board
    ?.querySelector('[data-cell="a9"]')
    ?.getBoundingClientRect();
  const last = board
    ?.querySelector('[data-cell="i1"]')
    ?.getBoundingClientRect();
  if (!first || !last || last.left <= first.left) return 0;
  return (last.left - first.left) / 8;
}

function mountFace(carry: Carry): HTMLElement {
  const doc = carry.piece.ownerDocument;
  const face = doc.createElement('span');
  face.dataset['wallFace'] = carry.orientation;
  face.setAttribute('aria-hidden', 'true');
  const pitch = cellPitch(carry.board);
  if (pitch > 0) face.style.setProperty('--wall-pitch', pitch + 'px');
  if ('popover' in face) face.popover = 'manual';
  carry.piece.after(face);
  if (typeof face.showPopover === 'function') face.showPopover();
  carry.piece.dataset['carried'] = 'true';
  return face;
}

class WallCarrier {
  private carry: Carry | null = null;
  suppressClick = false;
  constructor(private readonly props: WallTrayProps) {}

  down(e: PointerEvent, orientation: WallOrientation): void {
    const piece =
      e.target instanceof Element
        ? e.target.closest<HTMLElement>('[data-wall-piece]')
        : null;
    if (e.button !== 0 || !piece || !this.props.enabled) return;
    this.cancel();
    this.suppressClick = false;
    this.carry = {
      pointer: e.pointerId,
      origin: point(e),
      orientation,
      piece,
      board: boardNear(piece),
      face: null,
      moved: false,
      wall: null,
    };
    if (e.isTrusted) piece.setPointerCapture(e.pointerId);
  }

  move(e: PointerEvent): void {
    const carry = this.carry;
    if (!carry || carry.pointer !== e.pointerId) return;
    const at = point(e);
    const far = Math.hypot(at.x - carry.origin.x, at.y - carry.origin.y);
    if (!carry.moved && far < CARRY_THRESHOLD) return;
    carry.moved = true;
    this.suppressClick = true;
    carry.face ??= mountFace(carry);
    carry.face.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
    const wall = carry.board
      ? wallSlotAtPoint(carry.board, at, carry.orientation)
      : null;
    carry.face.dataset['snapped'] = String(wall !== null);
    if (wall === carry.wall) return;
    carry.wall = wall;
    this.props.onWallPreview(wall);
  }

  up(e: PointerEvent): void {
    const carry = this.carry;
    if (!carry || carry.pointer !== e.pointerId) return;
    this.move(e);
    const wall = carry.moved ? carry.wall : null;
    this.cancel();
    if (wall !== null) this.props.onWall(wall);
  }

  cancel(): void {
    const carry = this.carry;
    if (!carry) return;
    this.carry = null;
    carry.face?.remove();
    delete carry.piece.dataset['carried'];
    if (carry.wall !== null) this.props.onWallPreview(null);
  }
}

/**
 * Displays remaining Quoridor walls and controlled orientation choices.
 * Enabled pieces can be selected or dragged onto the nearby board, emitting
 * preview and placement callbacks; the caller owns selection and game state.
 */
export function WallTray(props: WallTrayProps): JSX.Element {
  const carrier = new WallCarrier(props);
  onCleanup(() => carrier.cancel());
  return (
    <div
      role="group"
      aria-label={props.label}
      data-component="WallTray"
      data-quoridor-wall-tray=""
      data-testid={`${props.testId}-wall-tray`}
      data-empty={String(props.remaining === 0)}
    >
      <For each={props.pieces} keyed={(piece) => piece.orientation}>
        {(piece) => (
          <button
            type="button"
            data-wall-piece={piece().orientation}
            data-testid={`${props.testId}-wall-piece-${piece().orientation}`}
            aria-label={piece().label}
            aria-pressed={piece().pressed ? 'true' : 'false'}
            aria-disabled={props.enabled ? 'false' : 'true'}
            onPointerDown={(e) => carrier.down(e, piece().orientation)}
            onPointerMove={(e) => carrier.move(e)}
            onPointerUp={(e) => carrier.up(e)}
            onPointerCancel={() => carrier.cancel()}
            onLostPointerCapture={() => carrier.cancel()}
            onClick={() => {
              if (carrier.suppressClick || !props.enabled) return;
              props.onPick(piece().orientation);
            }}
          >
            <span data-wall-bar="" aria-hidden="true" />
          </button>
        )}
      </For>
      <span data-wall-count="" aria-hidden="true">
        {props.remaining}
      </span>
    </div>
  );
}
