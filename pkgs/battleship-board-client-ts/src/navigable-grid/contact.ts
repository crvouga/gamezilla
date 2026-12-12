import { contactFrame, type Point } from './camera';

export type ShipDrag = {
  hull?: boolean;
  preview: (cell: string | null) => void;
  drop: (cell: string) => void;
};
type Ports = {
  cellAt: (p: Point) => string | null;
  pickup: (cell: string) => ShipDrag | undefined;
  navigate: (from: Point, to: Point, factor: number) => void;
  hold?: (cell: string) => boolean;
  cancelAim?: () => void;
  magnified: () => boolean;
};
type Frame = NonNullable<ReturnType<typeof contactFrame>>;

const withinSlop = (origin: Point, point: Point) =>
  Math.hypot(point.x - origin.x, point.y - origin.y) < 6;

const zoomFactor = (before: Frame, after: Frame) =>
  before.span && after.span ? after.span / before.span : 1;

const finishDrag = (ports: Ports, drag: ShipDrag, point: Point) => {
  const cell = ports.cellAt(point);
  if (cell) drag.drop(cell);
};

function pan(ports: Ports, before: Frame | null, after: Frame | null) {
  if (before && after)
    ports.navigate(before.center, after.center, zoomFactor(before, after));
}
function bindEnd(points: Map<number, Point>, discard: () => void) {
  return {
    active: (id: number) => points.has(id),
    cancel: () => {
      if (points.size) discard();
      points.clear();
    },
  };
}
export function contactGesture(ports: Ports) {
  const points = new Map<number, Point>();
  let origin: Point | null = null;
  let startCell: string | null = null;
  let drag: ShipDrag | undefined;
  let navigation = false;
  let moved = false;
  const discard = () => {
    ports.cancelAim?.();
    drag?.preview(null);
    drag = undefined;
    navigation = true;
    moved = true;
  };
  const down = (id: number, point: Point, cell: string | null) => {
    if (!points.size) {
      origin = point;
      startCell = cell;
      navigation = ports.magnified();
      moved = false;
    } else discard();
    points.set(id, point);
  };
  const move = (id: number, point: Point) => {
    if (!points.has(id) || !origin) return;
    const before = contactFrame(points);
    points.set(id, point);
    if (!moved) {
      if (withinSlop(origin, point)) return;
      drag = startCell ? ports.pickup(startCell) : undefined;
      if (drag?.hull) navigation = false;
      if (navigation) drag = undefined;
      ports.cancelAim?.();
    }
    moved = true;
    if (navigation) pan(ports, before, contactFrame(points));
    else drag?.preview(ports.cellAt(point));
  };
  const up = (id: number, point: Point) => {
    if (!points.has(id)) return;
    move(id, point);
    points.delete(id);
    if (!navigation && drag) finishDrag(ports, drag, point);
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
      discard();
      if (startCell && ports.hold?.(startCell)) return;
      ports.navigate(origin, origin, ports.magnified() ? 1 / 3 : 2);
    },
    suppressClick: () => moved,
  };
}
