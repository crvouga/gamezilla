import { beginExperience } from '@pkgs/observability-root-shared-ts/experience-metrics';
import {
  type GameCuePort,
  useGameCuePort,
} from '@pkgs/turn-game-client-ts/game-cue-port';
import { createEffect } from 'solid-js';

export type MatchedGameSeen = {
  readonly seeking: boolean;
  readonly waiting: boolean;
  readonly settled: boolean;
  readonly gameId: string | null;
  readonly playable: boolean;
};

function createSearchHeard(cues: GameCuePort): (seen: MatchedGameSeen) => void {
  let waiting: boolean | null = null;
  return (seen) => {
    if (!seen.seeking || !seen.settled) return;
    if (waiting === false && seen.waiting) cues.play('searching');
    waiting = seen.waiting;
  };
}

export function createMatchedGameReady(
  cues: GameCuePort
): (seen: MatchedGameSeen) => void {
  let searchingFrom: string | null | undefined;
  const searchHeard = createSearchHeard(cues);
  let pairing: {
    readonly gameId: string;
    readonly finish: (ok: boolean) => void;
  } | null = null;
  return (seen) => {
    searchHeard(seen);
    if (!seen.seeking) return;
    if (seen.waiting && searchingFrom === undefined)
      searchingFrom = seen.gameId;
    if (searchingFrom === undefined || seen.gameId === null) return;
    if (seen.gameId === searchingFrom) return;
    if (pairing?.gameId !== seen.gameId) {
      pairing = {
        gameId: seen.gameId,
        finish: beginExperience('matched-game-ready'),
      };
      cues.play('match-found');
    }
    if (!seen.playable) return;
    pairing.finish(true);
    pairing = null;
    searchingFrom = undefined;
  };
}

export function useMatchedGameReady(seen: () => MatchedGameSeen): void {
  createEffect(seen, createMatchedGameReady(useGameCuePort()));
}
