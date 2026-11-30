export type PaletteNavKey = {
  key: string;
  shiftKey: boolean;
};

export function nextPaletteSelection(args: {
  key: PaletteNavKey;
  current: number;
  count: number;
}): number | null {
  const { key, current, count } = args;
  if (count <= 0) return null;
  switch (key.key) {
    case 'ArrowDown':
      return (current + 1) % count;
    case 'ArrowUp':
      return (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    case 'Tab':
      return key.shiftKey
        ? (current - 1 + count) % count
        : (current + 1) % count;
    default:
      return null;
  }
}

export function clampPaletteSelection(current: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.max(current, 0), count - 1);
}
