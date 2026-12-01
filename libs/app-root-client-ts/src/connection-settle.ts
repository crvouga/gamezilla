import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';
import type { ConnectionCause } from './connection-cause';

export const CONNECTION_SETTLE_MS = 3_000;

function isTransient(cause: ConnectionCause): boolean {
  return (
    cause === 'checking' || cause === 'unreachable' || cause === 'deviceOffline'
  );
}

/**
 * Hides a missing connection until it has lasted {@link CONNECTION_SETTLE_MS},
 * so the startup probe, a socket reconnect or one failed request never flashes
 * "offline" or "can't be reached". The person's own choice to work offline and
 * coming back online show at once.
 */
export function createSettledConnectionCause(
  cause: Accessor<ConnectionCause>
): Accessor<ConnectionCause> {
  const timers = useTimers();
  const transient = createMemo(() => isTransient(cause()));
  const [lasted, setLasted] = createSignal(false);
  createEffect(transient, (isMissing) => {
    if (!isMissing) {
      setLasted(false);
      return;
    }
    const timer = timers.setTimeout(
      () => setLasted(true),
      CONNECTION_SETTLE_MS
    );
    return () => timers.clearTimeout(timer);
  });
  return () => {
    const current = cause();
    return isTransient(current) && !lasted() ? 'connected' : current;
  };
}
