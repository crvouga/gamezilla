import { offeredCapabilities } from '@pkgs/turn-game-shared-ts/game-rules';
import type { PuzzleSoundKind, TurnHarnessGame } from './harness-game';
import { assertKnownPuzzles, assertMorePuzzles } from './known-puzzles';

export const HEARD_PUZZLE_SOUNDS: readonly PuzzleSoundKind[] = ['move', 'end'];

export function assertPuzzlesAgree(
  game: TurnHarnessGame,
  fail: (problem: string) => void
): void {
  const offered = offeredCapabilities(game.shared.turnGame).includes('puzzles');
  assertPuzzleClientAgrees(game, offered, fail);
  assertKnownPuzzlesAgree(game, offered, fail);
  assertPuzzleSoundsAgree(game, offered, fail);
  assertKnownAndMorePuzzles(game, offered, fail);
}

function assertPuzzleClientAgrees(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  if (offered !== (game.client.puzzles !== undefined))
    fail(
      offered
        ? 'the game offers puzzles but its client has no puzzles part — give defineGameClient puzzles: { Board, … }'
        : 'its client has a puzzles part but the game offers no puzzles — make the client with this definition as its shared'
    );
}

function assertKnownPuzzlesAgree(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  const known = game.fixtures.puzzles;
  if (offered !== (known !== undefined))
    fail(
      known === undefined
        ? 'a game offering puzzles names known puzzles of its own (fixtures.puzzles)'
        : 'only a game offering puzzles names known puzzles'
    );
}

function assertPuzzleSoundsAgree(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  const sounds = game.puzzleSounds;
  if (!offered && sounds !== undefined)
    fail('only a game offering puzzles names puzzle sounds');
  if (!offered) return;
  const named = new Set(Object.values(sounds ?? {}));
  const missing = HEARD_PUZZLE_SOUNDS.filter((kind) => !named.has(kind));
  if (missing.length > 0)
    fail(
      `a game offering puzzles names the sounds its puzzles play (puzzleSounds) — none is a ${missing.join(', ')} sound`
    );
}

function assertKnownAndMorePuzzles(
  game: TurnHarnessGame,
  offered: boolean,
  fail: (problem: string) => void
): void {
  const known = game.fixtures.puzzles;
  const more = game.fixtures.morePuzzles;
  if (!offered && more !== undefined)
    fail('only a game offering puzzles names more puzzles');
  const puzzles = game.shared.turnGame.capabilities.puzzles;
  if (known === undefined || puzzles === undefined) return;
  const facts = {
    rules: game.shared.turnGame.rules,
    puzzles,
  };
  assertKnownPuzzles(facts, known, fail);
  if (more !== undefined) assertMorePuzzles(facts, known, more, fail);
}
