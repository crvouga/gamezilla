import { expect, test } from 'bun:test';
import { GAME_DEFINITIONS } from '@libs/games-shared-ts/game-plugins';
import { GAME_PUZZLE_PACKS } from '@libs/games-shared-ts/game-puzzle-packs';
import { assertPuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';

const REPLAY_EVERY_SEEDED_WITNESS_MS = 60_000;

for (const { gameId, packs } of GAME_PUZZLE_PACKS) {
  test(
    `${gameId} completes every seeded puzzle from its published position`,
    async () => {
      const definition = GAME_DEFINITIONS.find((game) => game.id === gameId);
      await definition?.turnGame?.rules.prepare?.();
      const content = definition?.puzzleContent;
      if (content === undefined)
        throw new Error(`${gameId} seeds packs but has no puzzle content`);
      expect(packs.length).toBeGreaterThan(0);
      assertPuzzleContent(gameId, content, packs);
    },
    REPLAY_EVERY_SEEDED_WITNESS_MS
  );
}
