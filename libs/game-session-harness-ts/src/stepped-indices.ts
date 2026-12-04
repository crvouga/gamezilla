export function steppedIndices(
  start: number,
  end: number,
  step: number
): readonly number[] {
  const count = Math.max(0, Math.ceil((end - start) / step));
  return Array.from({ length: count }, (_, index) => start + index * step);
}
