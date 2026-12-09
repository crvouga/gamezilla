import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import {
  booleanKvCodec,
  enumKvCodec,
} from '@pkgs/kv-root-shared-ts/kv-state-codec';
import {
  chessAnimation,
  chessAutoQueen,
  chessCoordinates,
  chessLastMove,
  chessLegalMoves,
} from './chess-board-preferences';

export type ChessSaved = {
  readonly coordinates?: boolean;
  readonly lastMove?: boolean;
  readonly legalMoves?: boolean;
  readonly autoQueen?: boolean;
  readonly animation?: 'normal' | 'fast' | 'off';
};

const VALUE = asKeyword('ui.prefs/value');
const SPEEDS = chessAnimation.options.map((option) => option.key);

function savedRecords(saved: ChessSaved): Map<Keyword, KvRecord> {
  const records = new Map<Keyword, KvRecord>();
  const toggles = [
    [chessCoordinates, saved.coordinates],
    [chessLastMove, saved.lastMove],
    [chessLegalMoves, saved.legalMoves],
    [chessAutoQueen, saved.autoQueen],
  ] as const;
  for (const [preference, value] of toggles)
    if (value !== undefined)
      records.set(preference.storageKey, booleanKvCodec(VALUE).encode(value));
  if (saved.animation !== undefined)
    records.set(
      chessAnimation.storageKey,
      enumKvCodec(VALUE, SPEEDS).encode(saved.animation)
    );
  return records;
}

export function chessSavedKv(saved: ChessSaved): Kv {
  const kept = savedRecords(saved);
  const kv: Kv = {
    get: (key: Keyword) => Promise.resolve(kept.get(key) ?? null),
    put: (key: Keyword, value: KvRecord) => {
      kept.set(key, value);
      return Promise.resolve();
    },
    zap: (key: Keyword) => {
      kept.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  return kv;
}
