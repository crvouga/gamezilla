import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';
export const EXPORT_READY_WITHIN_MS = 24 * 3_600_000;
export const EXPORT_DOWNLOADABLE_MS = 7 * 86_400_000;

export function timestampMs(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value.length === 0) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function exportReadyByMs(
  requestedAt: string | null | undefined
): number | null {
  const ms = timestampMs(requestedAt);
  return ms === null ? null : ms + EXPORT_READY_WITHIN_MS;
}

export function exportDownloadable(
  readyAt: string | null | undefined,
  nowMs: number
): boolean {
  const ms = timestampMs(readyAt);
  return ms !== null && nowMs - ms < EXPORT_DOWNLOADABLE_MS;
}

export function formatPrivacyDay(ms: number, locale: string): string {
  return dateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(ms));
}

export function formatPrivacyMoment(ms: number, locale: string): string {
  return dateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}
