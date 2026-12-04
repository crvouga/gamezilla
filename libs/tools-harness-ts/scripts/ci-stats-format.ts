import type { Distribution } from './ci-stats-history';

export function duration(seconds: number): string {
  if (seconds < 120) return `${String(Math.round(seconds))} s`;
  if (seconds < 7200) return `${(seconds / 60).toFixed(1)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

export function table(
  headers: readonly string[],
  rows: readonly (readonly string[])[]
): string {
  if (rows.length === 0) return '_none_';
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [
    line(headers),
    line(headers.map(() => '---')),
    ...rows.map(line),
  ].join('\n');
}

export function dist(
  value: Distribution,
  format: (n: number) => string
): string {
  if (value.count === 0) return 'n/a';
  return `${format(value.p50)} / ${format(value.p90)} / ${format(value.max)}`;
}

export function num(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function pairs(record: Readonly<Record<string, number>>): string {
  return Object.entries(record)
    .map(([key, count]) => `${key} ${String(count)}`)
    .join(', ');
}
