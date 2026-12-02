import type { ProductHarness } from '@libs/harness-ts/harness';
import { soundSourceKey } from '@libs/harness-ts/sound-source';
import { GAME_CUE_SOUNDS } from '@libs/spaces-client-ts/game-cue-sounds';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import { GAME_CUES, type GameCue } from '@pkgs/turn-game-shared-ts/game-cue';
import type { TurnHarnessGame } from './harness-game';

const CUE_OF_SOURCE: ReadonlyMap<string, GameCue> = new Map(
  GAME_CUES.map((cue) => [
    soundSourceKey(soundAssetUrls[GAME_CUE_SOUNDS[cue]]),
    cue,
  ])
);

export function cuesOfSources(sources: readonly unknown[]): readonly GameCue[] {
  return sources.flatMap((source) => {
    const cue =
      typeof source === 'string'
        ? CUE_OF_SOURCE.get(soundSourceKey(source))
        : undefined;
    return cue === undefined ? [] : [cue];
  });
}

export async function readGameCuesHeard(
  s: ProductHarness,
  actorId: string
): Promise<readonly GameCue[]> {
  const actor = s.actors.get(actorId);
  if (actor === undefined) throw new Error(`Missing sound device: ${actorId}`);
  return cuesOfSources(await actor.device.playedAudioSources());
}

export async function readGameSoundsHeard(
  s: ProductHarness,
  actorId: string,
  game: TurnHarnessGame
): Promise<readonly string[]> {
  const actor = s.actors.get(actorId);
  if (actor === undefined) throw new Error(`Missing sound device: ${actorId}`);
  const boardMoves = new Set(
    Object.entries(game.puzzleSounds ?? {}).flatMap(([source, kind]) =>
      kind === 'move' ? [soundSourceKey(source)] : []
    )
  );
  return (await actor.device.playedAudioSources()).flatMap((source) => {
    if (typeof source !== 'string') return [];
    const cue = CUE_OF_SOURCE.get(soundSourceKey(source));
    if (cue !== undefined) return [cue];
    return boardMoves.has(soundSourceKey(source)) ? ['move'] : [];
  });
}
