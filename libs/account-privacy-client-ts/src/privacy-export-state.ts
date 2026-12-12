import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import {
  EXPORT_DOWNLOADABLE_MS,
  exportReadyByMs,
  timestampMs,
} from './privacy-dates';
import type { AccountPrivacyRow } from './use-account-privacy';

export type ExportPhase = 'none' | 'preparing' | 'overdue' | 'readyToReplace';

export type ExportDownloadState =
  | { readonly kind: 'none' }
  | { readonly kind: 'ownerDenied' }
  | { readonly kind: 'expired' }
  | { readonly kind: 'arriving' }
  | { readonly kind: 'denied'; readonly denial: DenialView }
  | {
      readonly kind: 'ready';
      readonly summary: string;
      readonly detail: string;
    };

export function exportPhaseAt(
  row: AccountPrivacyRow | null,
  nowMs: number
): ExportPhase {
  const readyBy = exportReadyByMs(row?.requested_at);
  if (row?.export_status === 'Preparing')
    return readyBy !== null && nowMs >= readyBy ? 'overdue' : 'preparing';
  const readyAt = timestampMs(row?.ready_at);
  if (
    row?.export_status === 'Ready' &&
    readyAt !== null &&
    nowMs - readyAt < EXPORT_DOWNLOADABLE_MS
  )
    return 'readyToReplace';
  return 'none';
}

export function exportPhaseChangesAtMs(
  row: AccountPrivacyRow | null,
  phase: ExportPhase
): number | null {
  if (phase === 'preparing') return exportReadyByMs(row?.requested_at);
  const readyAt = timestampMs(row?.ready_at);
  return phase === 'readyToReplace' && readyAt !== null
    ? readyAt + EXPORT_DOWNLOADABLE_MS
    : null;
}
