import { expect, test } from 'bun:test';
import { chessPresentation } from '@libs/chess-root-client-ts/chess-game-presentation';

test("chess's stalemate and lack of mating material keep their own descriptions", () => {
  expect(chessPresentation.endingDescription('stalemate')).toBe(
    'By stalemate.'
  );
  expect(chessPresentation.endingDescription('insufficient material')).toBe(
    'Neither side can checkmate.'
  );
});
