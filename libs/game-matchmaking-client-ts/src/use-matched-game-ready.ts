import { beginExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { createEffect } from 'solid-js';

export type MatchedGameSeen = {
  readonly seeking: boolean;
  readonly waiting: boolean;
  readonly gameId: string | null;
  readonly playable: boolean;
};

export function createMatchedGameReady(): (seen: MatchedGameSeen) => void {
  let searchingFrom: string | null | undefined;
  let pairing: {
    readonly gameId: string;
    readonly finish: (ok: boolean) => void;
  } | null = null;
  return (seen) => {
    if (!seen.seeking) return;
    if (seen.waiting && searchingFrom === undefined)
      searchingFrom = seen.gameId;
    if (searchingFrom === undefined || seen.gameId === null) return;
    if (seen.gameId === searchingFrom) return;
    if (pairing?.gameId !== seen.gameId)
      pairing = {
        gameId: seen.gameId,
        finish: beginExperience('matched-game-ready'),
      };
    if (!seen.playable) return;
    pairing.finish(true);
    pairing = null;
    searchingFrom = undefined;
  };
}

export function useMatchedGameReady(seen: () => MatchedGameSeen): void {
  createEffect(seen, createMatchedGameReady());
}
