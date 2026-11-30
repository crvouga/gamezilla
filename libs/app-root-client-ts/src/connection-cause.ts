import type { OriginAvailabilityPhase } from '@pkgs/http-client-shared-ts/origin-availability';

export type ConnectionCause =
  | 'connected'
  | 'checking'
  | 'workingOffline'
  | 'deviceOffline'
  | 'unreachable';

export type ConnectionState = 'connected' | 'missing' | 'checking';

export function resolveConnectionCause(args: {
  readonly workingOffline: boolean;
  readonly deviceOnline: boolean;
  readonly origin: OriginAvailabilityPhase;
  readonly syncLive: boolean;
}): ConnectionCause {
  if (args.workingOffline) return 'workingOffline';
  if (!args.deviceOnline) return 'deviceOffline';
  if (args.origin === 'available' || args.syncLive) return 'connected';
  if (args.origin === 'probing') return 'checking';
  return 'unreachable';
}

export function connectionStateOf(cause: ConnectionCause): ConnectionState {
  if (cause === 'connected') return 'connected';
  if (cause === 'checking') return 'checking';
  return 'missing';
}
