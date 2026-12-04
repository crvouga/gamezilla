import type { Slo, TimeWindow } from './model';

const UNIT_MS: ReadonlyMap<string, number> = new Map([
  ['s', 1000],
  ['m', 60_000],
  ['h', 3_600_000],
  ['d', 86_400_000],
  ['w', 604_800_000],
]);

const DURATION = /^(\d+)([smhdw])$/;
const START_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?Z?$/;

export const UTC_ZONES: readonly string[] = ['UTC', 'Etc/UTC', 'GMT'];

export function parseDuration(text: string): number | null {
  const match = DURATION.exec(text);
  if (match === null) return null;
  const count = Number(match[1]);
  const unitMs = UNIT_MS.get(String(match[2]));
  if (unitMs === undefined) return null;
  const ms = count * unitMs;
  return count > 0 && Number.isSafeInteger(ms) ? ms : null;
}

export function parseStartTime(text: string): number | null {
  const match = START_TIME.exec(text);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const back = new Date(ms);
  const exact =
    back.getUTCFullYear() === year &&
    back.getUTCMonth() === month - 1 &&
    back.getUTCDate() === day &&
    back.getUTCHours() === hour &&
    back.getUTCMinutes() === minute &&
    back.getUTCSeconds() === second;
  return exact ? ms : null;
}

export type WindowBounds = { readonly startMs: number; readonly endMs: number };

export function windowBounds(
  slo: Pick<Slo, 'timeWindow'>,
  nowMs: number
): WindowBounds {
  return timeWindowBounds(slo.timeWindow, nowMs);
}

export function timeWindowBounds(
  window: TimeWindow,
  nowMs: number
): WindowBounds {
  const durationMs = parseDuration(window.duration);
  if (durationMs === null) {
    throw new Error(`openslo: bad window duration "${window.duration}"`);
  }
  if (window.isRolling || window.calendar === null) {
    return { startMs: nowMs - durationMs, endMs: nowMs };
  }
  const { startTime, timeZone } = window.calendar;
  if (!UTC_ZONES.includes(timeZone)) {
    throw new Error(`openslo: time zone ${timeZone} is not supported (UTC)`);
  }
  const originMs = parseStartTime(startTime);
  if (originMs === null) {
    throw new Error(`openslo: bad calendar startTime "${startTime}"`);
  }
  const period = Math.floor((nowMs - originMs) / durationMs);
  return { startMs: originMs + period * durationMs, endMs: nowMs };
}

export function withinBounds(atMs: number, bounds: WindowBounds): boolean {
  return atMs >= bounds.startMs && atMs <= bounds.endMs;
}
