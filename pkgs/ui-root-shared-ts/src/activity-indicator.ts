export const ACTIVITY_PETALS = 8;

export const ACTIVITY_REVOLUTION_MS = 1000;

const VIEWBOX = 100;
const PETAL_WIDTH = 14;
const PETAL_TOP = 10;
const PETAL_LENGTH = 20;
const TAIL_OPACITY = 0.3;

export type ActivityPetal = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly angle: number;
  readonly opacity: number;
};

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export const ACTIVITY_PETAL_SHAPES: readonly ActivityPetal[] = Array.from(
  { length: ACTIVITY_PETALS },
  (_, index) => ({
    x: round((VIEWBOX - PETAL_WIDTH) / 2),
    y: PETAL_TOP,
    width: PETAL_WIDTH,
    height: PETAL_LENGTH,
    radius: 4,
    angle: (360 - index * (360 / ACTIVITY_PETALS)) % 360,
    opacity: round(1 - (index * (1 - TAIL_OPACITY)) / (ACTIVITY_PETALS - 1)),
  })
);

export const ACTIVITY_VIEWBOX = `0 0 ${VIEWBOX} ${VIEWBOX}`;

export function petalTransform(petal: ActivityPetal): string {
  return `rotate(${petal.angle} ${VIEWBOX / 2} ${VIEWBOX / 2})`;
}

export function activityIndicatorMarkup(size: number): string {
  const petals = ACTIVITY_PETAL_SHAPES.map(
    (petal) =>
      `<rect x="${petal.x}" y="${petal.y}" width="${petal.width}" height="${petal.height}" rx="${petal.radius}" transform="${petalTransform(petal)}" opacity="${petal.opacity}"/>`
  ).join('');
  return `<span class="activity-socket"><svg class="activity-indicator" width="${size}" height="${size}" viewBox="${ACTIVITY_VIEWBOX}" fill="currentColor" aria-hidden="true">${petals}</svg></span>`;
}
