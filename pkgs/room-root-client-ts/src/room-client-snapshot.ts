import type { RoomError, RoomState } from '@pkgs/room-root-shared-ts/types';
import { RoomMetaAttr } from './room-meta';

const IS_SYNCED_KEY = RoomMetaAttr.isSynced.key;
const IS_CONNECTED_KEY = RoomMetaAttr.isConnected.key;
const HAS_ROSTER_KEY = RoomMetaAttr.hasRoster.key;
const LAST_ERROR_KEY = RoomMetaAttr.lastError.key;

export type SnapshotCache<S extends RoomState> = {
  display: S;
  synced: boolean;
  connected: boolean;
  hasRoster: boolean;
  lastError: RoomError | Error | null;
  built: S | null;
  builtFrom: S | null;
  builtSynced: boolean;
  builtConnected: boolean;
  builtHasRoster: boolean;
  builtError: RoomError | Error | null;
  readonly freeze: boolean;
};

export function createSnapshotCache<S extends RoomState>(
  freeze: boolean,
  display: S
): SnapshotCache<S> {
  return {
    display,
    synced: false,
    connected: false,
    hasRoster: false,
    lastError: null,
    built: null,
    builtFrom: null,
    builtSynced: false,
    builtConnected: false,
    builtHasRoster: false,
    builtError: null,
    freeze,
  };
}

function isCurrent<S extends RoomState>(c: SnapshotCache<S>): boolean {
  return (
    c.built !== null &&
    c.builtFrom === c.display &&
    c.builtSynced === c.synced &&
    c.builtConnected === c.connected &&
    c.builtHasRoster === c.hasRoster &&
    c.builtError === c.lastError
  );
}

function recordBuilt<S extends RoomState>(c: SnapshotCache<S>, built: S): void {
  c.built = built;
  c.builtFrom = c.display;
  c.builtSynced = c.synced;
  c.builtConnected = c.connected;
  c.builtHasRoster = c.hasRoster;
  c.builtError = c.lastError;
}

export function readSnapshot<S extends RoomState>(c: SnapshotCache<S>): S {
  const current = c.built;
  if (current !== null && isCurrent(c)) return current;
  const display = c.display;
  const merged: S = {
    ...display,
    [IS_SYNCED_KEY]: RoomMetaAttr.isSynced.parse(c.synced),
    [IS_CONNECTED_KEY]: RoomMetaAttr.isConnected.parse(c.connected),
    [HAS_ROSTER_KEY]: RoomMetaAttr.hasRoster.parse(c.hasRoster),
    [LAST_ERROR_KEY]: RoomMetaAttr.lastError.parse(c.lastError),
  };
  const built: S = c.freeze ? Object.freeze(merged) : merged;
  recordBuilt(c, built);
  return built;
}
