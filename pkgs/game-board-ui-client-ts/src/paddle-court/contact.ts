import type { CourtSide } from '../paddle-court-input';

export type Grip = {
  side: CourtSide;
  x: number;
  y: number;
  grabbed?: { anchor: number; offset: number } | undefined;
  dragged: boolean;
};

export function moved(start: { x: number; y: number }, event: PointerEvent) {
  return Math.hypot(start.x - event.clientX, start.y - event.clientY) >= 8;
}

export type CourtGeometry = {
  width: number;
  height: number;
  paddles: readonly {
    side: CourtSide;
    x: number;
    y: number;
    width: number;
    height: number;
  }[];
};

export function gripAt(
  geometry: CourtGeometry,
  side: CourtSide,
  event: PointerEvent,
  rect: DOMRect
): Grip {
  const paddle = geometry.paddles.find((p) => p.side === side);
  const grip: Grip = {
    side,
    x: event.clientX,
    y: event.clientY,
    dragged: false,
  };
  if (!paddle || rect.height <= 0) return grip;
  const dx =
    event.clientX - rect.left - (rect.width * paddle.x) / geometry.width;
  const anchor = paddle.y / geometry.height;
  const offset = event.clientY - rect.top - rect.height * anchor;
  if (
    Math.abs(dx) <=
      Math.max(22, (paddle.width * rect.width) / geometry.width) &&
    Math.abs(offset) <=
      Math.max(22, (paddle.height * rect.height) / geometry.height / 2)
  )
    grip.grabbed = { anchor, offset };
  return grip;
}

export function suppressPointerClick(event: MouseEvent) {
  if (event.detail > 0) event.stopPropagation();
}
