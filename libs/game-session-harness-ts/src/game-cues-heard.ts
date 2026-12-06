import type { ProductHarness } from '@libs/harness-ts/harness';
import { soundSourceKey } from '@libs/harness-ts/sound-source';
import { GAME_CUE_SOUNDS } from '@pkgs/game-sensory-client-ts/game-sound-theme';
import { soundAssetUrls } from '@pkgs/sounds-shared-ts/sound-urls';
import { GAME_CUES, type GameCue } from '@pkgs/turn-game-shared-ts/game-cue';
import type { TurnHarnessGame } from './harness-game';

const CUE_OF_SOURCE: ReadonlyMap<string, GameCue> = new Map(
  GAME_CUES.map((cue) => [
    soundSourceKey(soundAssetUrls[GAME_CUE_SOUNDS[cue]]),
    cue,
  ])
);

export const BOARD_END = 'board-end';

export const RESULT_SOUNDS: readonly string[] = [
  'win',
  'lose',
  'draw',
  'resign',
  'time-expired',
  'game-end',
  BOARD_END,
];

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

const BOARD_SOUND_NAMES: Readonly<Record<string, string>> = {
  move: 'move',
  end: BOARD_END,
};

function boardSoundNames(game: TurnHarnessGame): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const [source, kind] of Object.entries(game.puzzleSounds ?? {})) {
    const name = BOARD_SOUND_NAMES[kind];
    if (name !== undefined) names.set(soundSourceKey(source), name);
  }
  return names;
}

export async function readGameSoundsHeard(
  s: ProductHarness,
  actorId: string,
  game: TurnHarnessGame
): Promise<readonly string[]> {
  const actor = s.actors.get(actorId);
  if (actor === undefined) throw new Error(`Missing sound device: ${actorId}`);
  const boardSounds = boardSoundNames(game);
  return (await actor.device.playedAudioSources()).flatMap((source) => {
    if (typeof source !== 'string') return [];
    const cue = CUE_OF_SOURCE.get(soundSourceKey(source));
    if (cue !== undefined) return [cue];
    const boardSound = boardSounds.get(soundSourceKey(source));
    return boardSound === undefined ? [] : [boardSound];
  });
}
