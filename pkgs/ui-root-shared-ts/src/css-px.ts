export function cssPx(value: number | string): string {
  if (typeof value === 'number') return value === 0 ? '0' : `${value}px`;
  return value;
}

export function cssGap(step: number): string {
  return cssPx(step * 4);
}
