import type { ProductHarness } from '@libs/harness-ts/harness';
import { soundSourceKey } from '@libs/harness-ts/sound-source';
import type { GameCue } from '@pkgs/turn-game-shared-ts/game-cue';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { cuesOfSources } from './game-cues-heard';
import type { PuzzleSoundKind, TurnHarnessGame } from './harness-game';
import { turnHarnessGameOf } from './harness-game-of';

const PUZZLE_CUE_SOUNDS: Readonly<Partial<Record<GameCue, PuzzleSoundKind>>> = {
  'puzzle-correct': 'correct move',
  'puzzle-wrong': 'wrong move',
  'puzzle-solved': 'solved',
  'pack-completed': 'solved',
  'rating-gain': 'rating',
  'rating-loss': 'rating',
};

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

function cuePuzzleSound(cue: GameCue | undefined): PuzzleSoundKind | undefined {
  return cue === undefined ? undefined : PUZZLE_CUE_SOUNDS[cue];
}

export async function readPuzzleSoundsPlayed(
  s: ProductHarness,
  actorId: string,
  gameId: string
): Promise<readonly PuzzleSoundKind[]> {
  return (await readPuzzleSoundEvidence(s, actorId, gameId)).sounds;
}

export async function readPuzzleSoundEvidence(
  s: ProductHarness,
  actorId: string,
  gameId: string
) {
  const named = new Map<string, PuzzleSoundKind>(
    Object.entries(turnHarnessGameOf(s, gameId).puzzleSounds ?? {}).map(
      ([source, kind]) => [soundSourceKey(source), kind]
    )
  );
  const actor = s.actors.get(actorId);
  if (actor === undefined) throw new Error(`Missing sound device: ${actorId}`);
  const sources = await actor.device.playedAudioSources();
  const sounds = sources.flatMap((source) => {
    const kind =
      typeof source === 'string'
        ? (named.get(soundSourceKey(source)) ??
          cuePuzzleSound(cuesOfSources([source])[0]))
        : undefined;
    return kind === undefined ? [] : [kind];
  });
  return { sources, sounds };
}
