import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { jsonKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { type Accessor, createSignal } from 'solid-js';

const GAME_ID_CODEC = jsonKvCodec<string>(
  asKeyword('chess.multiplayer/game-id'),
  (value): value is string => typeof value === 'string'
);

export const FLIPPED_GAME = asKeyword('chess.multiplayer/flipped-game');
export const WARNED_GAME = asKeyword('chess.multiplayer/low-on-time-warned');

export function useGameMark(key: Keyword): {
  readonly ready: Accessor<boolean>;
  readonly marks: (gameId: string) => boolean;
  readonly mark: (gameId: string, on: boolean) => void;
} {
  const [ready, setReady] = createSignal(false);
  const [marked, setMarked] = createKvState<string>({
    key,
    default: '',
    codec: GAME_ID_CODEC,
    onHydrated: () => setReady(true),
  });
  return {
    ready,
    marks: (gameId) => marked() === gameId,
    mark: (gameId, on) => setMarked(on ? gameId : ''),
  };
}
