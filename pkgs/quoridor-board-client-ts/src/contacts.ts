import type { BoardCamera, Point } from './board-camera';

import { wallAtPoint } from './wall-at-point';

export type BoardInput = {
  readonly interactive: boolean;
  readonly tool: 'h' | 'v' | 'move';
  readonly pawn: string;
  readonly direct: boolean;
  onWallPreview(wall: string | null): void;
  onWall(wall: string): void;
  onIllegalPawn(): void;
  onDrop(cell: string): void;
  onPreview(cell: string | null): void;
};

type Grip = {
  origin: Point;
  cell: HTMLElement | null;
  dragged: boolean;
  wall: { preview: string | null } | null;
};
const point = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const middle = (a: Point, b: Point) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

type Release = {
  wall: string | null;
  cell: HTMLElement | null;
  drop: boolean;
  grip: Grip | null;
};

export class BoardContacts {
  private readonly points = new Map<number, Point>();
  private grip: Grip | null = null;
  private navigation = false;
  suppressClick = false;
  constructor(
    private readonly camera: BoardCamera,
    private readonly input: BoardInput
  ) {}

  down(e: PointerEvent): void {
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    const cell = e.target.closest<HTMLElement>('[data-cell]');
    this.points.set(e.pointerId, point(e));
    if (this.points.size === 1) {
      this.suppressClick = false;
      const wall =
        this.input.interactive && this.input.direct
          ? wallAtPoint(this.camera.board, point(e))
          : null;
      this.grip = {
        origin: point(e),
        cell,
        dragged: false,
        wall: wall === null ? null : { preview: wall },
      };
      if (wall !== null) this.input.onWallPreview(wall);
    } else {
      this.navigation = true;
      this.suppressClick = true;
      this.clearGrip();
    }
    if (e.isTrusted) e.target.setPointerCapture(e.pointerId);
  }

  private cellAt(p: Point): HTMLElement | null {
    const board = this.camera.board;
    const target = board.ownerDocument
      .elementFromPoint(p.x, p.y)
      ?.closest<HTMLElement>('[data-cell]');
    return target && board.contains(target) ? target : null;
  }

  move(e: PointerEvent): void {
    const prev = this.points.get(e.pointerId);
    if (!prev) return;
    const next = point(e);
    this.points.set(e.pointerId, next);
    const other = [...this.points].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      if (this.points.size === 2)
        this.camera.move(
          middle(prev, other),
          middle(next, other),
          distance(next, other) / Math.max(1, distance(prev, other))
        );
      return;
    }
    if (
      !this.navigation &&
      this.grip &&
      !this.grip.dragged &&
      distance(next, this.grip.origin) < 8
    )
      return;
    this.suppressClick = true;
    if (this.shouldPan()) {
      this.navigation = true;
      this.camera.move(prev, next, 1);
    } else this.drag(next);
  }

  private shouldPan() {
    return (
      this.navigation ||
      (this.camera.scale > 1 &&
        !this.grip?.wall &&
        this.grip?.cell?.dataset['cell'] !== this.input.pawn)
    );
  }

  private drag(p: Point): void {
    const grip = this.grip;
    if (!grip) return;
    grip.dragged = true;
    if (!this.input.interactive) return;
    if (grip.wall) {
      const preview =
        this.camera.scale > 1 && !this.camera.contains(p)
          ? null
          : wallAtPoint(this.camera.board, p);
      if (grip.wall.preview === preview) return;
      grip.wall.preview = preview;
      this.input.onWallPreview(preview);
    } else if (this.input.tool !== 'move') {
      this.input.onPreview(this.cellAt(p)?.dataset['cell'] ?? null);
    } else if (grip.cell?.dataset['cell'] === this.input.pawn) {
      grip.cell.dataset['lifted'] = 'true';
      grip.cell.style.setProperty(
        '--lift-x',
        (p.x - grip.origin.x) / this.camera.scale + 'px'
      );
      grip.cell.style.setProperty(
        '--lift-y',
        (p.y - grip.origin.y) / this.camera.scale + 'px'
      );
    }
  }

  up(e: PointerEvent): void {
    const grip = this.grip;
    if (!this.points.has(e.pointerId)) return;
    this.move(e);
    const wall =
      !this.navigation && this.input.interactive
        ? (grip?.wall?.preview ?? null)
        : null;
    if (grip?.wall) this.suppressClick = true;
    const drop = this.isPawnDrop(grip);
    const cell = drop ? this.cellAt(point(e)) : null;
    this.points.delete(e.pointerId);
    if (!this.points.size) this.navigation = false;
    this.clearGrip();
    this.settleRelease({ wall, cell, drop, grip });
  }

  private isPawnDrop(grip: Grip | null): boolean {
    return (
      !grip?.wall &&
      !this.navigation &&
      !!grip?.dragged &&
      this.input.interactive &&
      (this.input.tool !== 'move' ||
        grip.cell?.dataset['cell'] === this.input.pawn)
    );
  }

  private settleRelease(release: Release): void {
    const { wall, cell, drop, grip } = release;
    if (wall !== null) {
      this.input.onWall(wall);
      return;
    }
    const id = cell?.dataset['cell'];
    if (
      id &&
      (!this.input.direct || cell?.dataset['tone'] !== 'occupied') &&
      cell?.getAttribute('aria-disabled') === 'false'
    ) {
      this.input.onDrop(id);
    } else if (drop && cell) {
      this.input.onIllegalPawn();
    } else if (this.isTappedDisabledPawn(grip)) {
      this.input.onIllegalPawn();
    }
  }

  private isTappedDisabledPawn(grip: Grip | null): boolean {
    const cell = grip?.cell;
    return (
      this.input.direct &&
      this.input.interactive &&
      !this.suppressClick &&
      !!cell &&
      cell.dataset['cell'] !== this.input.pawn &&
      cell.getAttribute('aria-disabled') === 'true'
    );
  }

  lost(e: PointerEvent): void {
    if (this.points.has(e.pointerId)) this.cancel();
  }

  cancel(): void {
    if (this.points.size) this.suppressClick = true;
    this.points.clear();
    this.navigation = false;
    this.clearGrip();
  }

  private clearGrip(): void {
    const cell = this.grip?.cell;
    if (cell) {
      delete cell.dataset['lifted'];
      cell.style.removeProperty('--lift-x');
      cell.style.removeProperty('--lift-y');
    }
    if (this.grip?.wall) this.input.onWallPreview(null);
    if (this.grip?.dragged || this.navigation) this.input.onPreview(null);
    this.grip = null;
  }
}
