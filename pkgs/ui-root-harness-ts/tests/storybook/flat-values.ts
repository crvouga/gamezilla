const RECESSED_EDGE =
  'inset 0 0 0 var(--ui-ring-hairline) var(--ui-color-text-secondary)';

export function flatValue(name: string): string {
  if (name === '--ui-elev-inset') return RECESSED_EDGE;
  if (name.startsWith('--ui-lighting-')) return '0';
  return 'none';
}
