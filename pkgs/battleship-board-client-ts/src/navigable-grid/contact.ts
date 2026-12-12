export type Point = { x: number; y: number };
export type ShipDrag = {
  preview: (cell: string | null) => void;
  drop: (cell: string) => void;
};
type Ports = {
  cellAt: (p: Point) => string | null;
  pickup: (cell: string) => ShipDrag | undefined;
  hold?: (cell: string) => boolean;
  cancelAim?: () => void;
};

const withinSlop = (origin: Point, point: Point) =>
  Math.hypot(point.x - origin.x, point.y - origin.y) < 6;

const finishDrag = (ports: Ports, drag: ShipDrag, point: Point) => {
  const cell = ports.cellAt(point);
  if (cell) drag.drop(cell);
};

function bindEnd(points: Set<number>, discard: () => void) {
  return {
    active: (id: number) => points.has(id),
    cancel: () => {
      if (points.size) discard();
      points.clear();
    },
  };
}
export function contactGesture(ports: Ports) {
  const points = new Set<number>();
  let origin: Point | null = null;
  let startCell: string | null = null;
  let drag: ShipDrag | undefined;
  let moved = false;
  const discard = () => {
    ports.cancelAim?.();
    drag?.preview(null);
    drag = undefined;
    moved = true;
  };
  const down = (id: number, point: Point, cell: string | null) => {
    if (!points.size) {
      origin = point;
      startCell = cell;
      moved = false;
    } else discard();
    points.add(id);
  };
  const move = (id: number, point: Point) => {
    if (!points.has(id) || !origin) return;

    if (!moved) {
      if (withinSlop(origin, point)) return;
      drag = startCell ? ports.pickup(startCell) : undefined;
      ports.cancelAim?.();
    }
    moved = true;
    drag?.preview(ports.cellAt(point));
  };
  const up = (id: number, point: Point) => {
    if (!points.has(id)) return;
    move(id, point);
    points.delete(id);
    if (drag) finishDrag(ports, drag, point);
    drag?.preview(null);
    drag = undefined;
  };
  return {
    down,
    move,
    up,
    ...bindEnd(points, discard),
    hold: (id: number) => {
      if (moved || !points.has(id) || !origin) return;
      if (startCell && ports.hold?.(startCell)) moved = true;
    },
    suppressClick: () => moved,
  };
}
