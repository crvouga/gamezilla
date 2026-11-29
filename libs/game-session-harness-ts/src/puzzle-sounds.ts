/**
 * What a solver hears of a game's puzzles: the sounds the app's audio
 * actually played on their device (its recording playback port), each as
 * the game names it (`HarnessGame.puzzleSounds`); the app's other sounds
 * are not the puzzle's.
 */

import type { ProductHarness } from '@libs/harness-ts/harness';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { PuzzleSoundKind, TurnHarnessGame } from './harness-game';
import { turnHarnessGameOf } from './harness-game-of';
import { puzzleSoundSourceKey } from './puzzle-sound-source';

/** The declared continuation: the correct cue, the solver's move and any reply. */
export function puzzleContinuationSounds(
  game: TurnHarnessGame
): readonly PuzzleSoundKind[] {
  const puzzles = game.shared.turnGame.capabilities.puzzles;
  if (puzzles === undefined) throw new Error(`${game.label} offers no puzzles`);
  return [
    'correct move',
    ...Array<PuzzleSoundKind>(puzzleLineLayout(puzzles).solverStep).fill(
      'move'
    ),
  ];
}

/** Every puzzle sound `gameId`'s puzzles played on the device, oldest first. */
export async function readPuzzleSoundsPlayed(
  s: ProductHarness,
  actorId: string,
  gameId: string
): Promise<readonly PuzzleSoundKind[]> {
  return (await readPuzzleSoundEvidence(s, actorId, gameId)).sounds;
}

/** Retain device sources beside their recognized cues for failed hearing checks. */
export async function readPuzzleSoundEvidence(
  s: ProductHarness,
  actorId: string,
  gameId: string
) {
  const named = new Map<string, PuzzleSoundKind>(
    Object.entries(turnHarnessGameOf(s, gameId).puzzleSounds ?? {}).map(
      ([source, kind]) => [puzzleSoundSourceKey(source), kind]
    )
  );
  const actor = s.actors.get(actorId);
  if (actor === undefined) throw new Error(`Missing sound device: ${actorId}`);
  const sources = await actor.device.playedAudioSources();
  const sounds = sources.flatMap((source) => {
    const kind =
      typeof source === 'string'
        ? named.get(puzzleSoundSourceKey(source))
        : undefined;
    return kind === undefined ? [] : [kind];
  });
  return { sources, sounds };
}
