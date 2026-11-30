import { beginExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import { createEffect } from 'solid-js';

export type MatchedGameSeen = {
  /** This device's person is the one finding an opponent. */
  readonly seeking: boolean;
  /** The search is still waiting for an opponent. */
  readonly waiting: boolean;
  /** The matched game this device holds, if any. */
  readonly gameId: string | null;
  /** That game can be played here: its room is open and its board shown. */
  readonly playable: boolean;
};

/**
 * From the moment this device learns its waiting search found an opponent
 * (a new matched game arrives) until that game can be played here. A game
 * already held when the search began is not the pairing; a game that never
 * becomes playable counts as late once the target's time has passed.
 */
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

/** Time this screen's pairings, from what it reads of the search and the game. */
export function useMatchedGameReady(seen: () => MatchedGameSeen): void {
  createEffect(seen, createMatchedGameReady());
}
