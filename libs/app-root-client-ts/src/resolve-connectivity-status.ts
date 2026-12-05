import type { SyncConnectionState } from '@pkgs/sync-engine-client-ts/sync-status';
import type { StatusDotStatus } from '@pkgs/ui-root-client-ts/status-dot';

export function resolveConnectivityStatus(args: {
  readonly browserOnline: boolean;
  readonly workingOffline?: boolean;
  readonly syncOnline: boolean;
  readonly syncError: boolean;
  readonly connection: SyncConnectionState;
  readonly hasSynced: boolean;
}): StatusDotStatus {
  if (args.workingOffline) return 'offline';
  const live =
    args.connection === 'connected' &&
    args.hasSynced &&
    args.syncOnline &&
    !args.syncError;
  if (live) return 'online';
  if (!args.browserOnline) return 'offline';
  if (args.syncError || !args.syncOnline) return 'warning';
  return 'pending';
}
