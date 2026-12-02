import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { type Accessor, createEffect } from 'solid-js';
import type { ConnectionCause } from './connection-cause';

export type HeardConnection = 'unknown' | 'connected' | 'missing' | 'chosen';

export type ConnectionHearing = {
  readonly heard: HeardConnection;
  readonly cue: UiCue | undefined;
};

function isMissing(cause: ConnectionCause): boolean {
  return cause === 'deviceOffline' || cause === 'unreachable';
}

function stays(heard: HeardConnection): ConnectionHearing {
  return { heard, cue: undefined };
}

function hearReturn(heard: HeardConnection): ConnectionHearing {
  return heard === 'missing'
    ? { heard: 'connected', cue: 'connection-restored' }
    : stays('connected');
}

function hearLoss(heard: HeardConnection): ConnectionHearing {
  if (heard === 'connected') {
    return { heard: 'missing', cue: 'connection-lost' };
  }
  return stays(heard === 'chosen' ? 'missing' : heard);
}

export function hearConnection(
  heard: HeardConnection,
  raw: ConnectionCause,
  settled: ConnectionCause
): ConnectionHearing {
  if (settled === 'workingOffline') return stays('chosen');
  if (settled === 'connected') {
    return raw === 'connected' ? hearReturn(heard) : stays(heard);
  }
  return isMissing(settled) ? hearLoss(heard) : stays(heard);
}

export function useConnectionCues(
  raw: Accessor<ConnectionCause>,
  settled: Accessor<ConnectionCause>
): void {
  const cue = useUiCue();
  let heard: HeardConnection = 'unknown';
  createEffect(
    () => ({ raw: raw(), settled: settled() }),
    (now) => {
      const hearing = hearConnection(heard, now.raw, now.settled);
      heard = hearing.heard;
      if (hearing.cue !== undefined) cue(hearing.cue);
    }
  );
}
