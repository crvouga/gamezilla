import type { TimeRange } from '@pkgs/observability-root-shared-ts/types';

const UNIT_MS: ReadonlyMap<string, number> = new Map([
  ['m', 60_000],
  ['h', 3_600_000],
  ['d', 86_400_000],
]);

export function parseDuration(value: string): number | undefined {
  const match = /^(\d+)(m|h|d)$/.exec(value);
  if (match === null) return undefined;
  const unitMs = UNIT_MS.get(match[2] ?? '');
  if (unitMs === undefined) return undefined;
  return Number(match[1]) * unitMs;
}

export function resolveRange(
  nowMs: number,
  windowText = '10m',
  atText?: string
): TimeRange | undefined {
  const durationMs = parseDuration(windowText);
  if (durationMs === undefined) return undefined;
  const atMs = atText === undefined ? nowMs : resolveInstant(atText, nowMs);
  if (atMs === undefined) return undefined;
  return { startMs: atMs - durationMs, endMs: atMs };
}

function resolveInstant(value: string, nowMs: number): number | undefined {
  if (/^\d+$/.test(value)) return epochInstant(value);
  const ago = /^(\d+)(m|h|d) ago$/.exec(value);
  if (ago !== null) return agoInstant(ago[1] ?? '', ago[2] ?? '', nowMs);
  const relativeDay = /^(today|yesterday)(?:\s+(\d{1,2}):(\d{2}))?$/i.exec(
    value.trim()
  );
  if (relativeDay !== null) return relativeDayInstant(relativeDay, nowMs);
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function epochInstant(digits: string): number {
  const raw = Number(digits);
  return raw < 10_000_000_000 ? raw * 1000 : raw;
}

function agoInstant(
  amount: string,
  unit: string,
  nowMs: number
): number | undefined {
  const duration = parseDuration(`${amount}${unit}`);
  return duration === undefined ? undefined : nowMs - duration;
}

function relativeDayInstant(
  match: RegExpExecArray,
  nowMs: number
): number | undefined {
  const hour = Number(match[2] ?? '0');
  const minute = Number(match[3] ?? '0');
  if (hour > 23 || minute > 59) return undefined;
  const now = new Date(nowMs);
  const dayOffset = match[1]?.toLowerCase() === 'yesterday' ? -1 : 0;
  return Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + dayOffset,
    hour,
    minute
  );
}

export function formatRange(range: TimeRange): string {
  return `${new Date(range.startMs).toISOString()} .. ${new Date(range.endMs).toISOString()} (UTC)`;
}
