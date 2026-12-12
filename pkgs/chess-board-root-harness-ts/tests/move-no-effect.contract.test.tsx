import { expect, test } from 'bun:test';
import {
  boardSystem,
  readBoard,
  readProbe,
  selectSquare,
  setupBoard,
} from '@pkgs/chess-board-root-harness-ts/chess-board';
import { dragPiece } from '@pkgs/chess-board-root-harness-ts/interaction-actions';
import {
  readCompletedFeedback,
  readMovePayloads,
} from '@pkgs/chess-board-root-harness-ts/interaction-reads';
import { Chess, SQUARES } from 'chess.js';
import { NO_EFFECT_CASES } from './move-emission-contract-fixtures';
import { paintedPieces } from './move-emission-oracle';

test.each(NO_EFFECT_CASES)(
  '$name have no event, position or sound effect',
  async (input) => {
    await using board = await boardSystem.run({ seed: 424242 });
    const oracle = new Chess(input.fen);
    const candidates = SQUARES.filter(
      (square) =>
        !input.interactive ||
        oracle.isGameOver() ||
        oracle.get(square)?.color !== oracle.turn()
    );
    expect(candidates).toHaveLength(
      input.interactive && !oracle.isGameOver() ? 48 : 64
    );
    await board.apply(setupBoard, {
      fen: input.fen,
      interactive: input.interactive,
      animations: false,
    });
    for (const square of candidates) {
      await board.apply(selectSquare, square);
      expect(await board.read(readProbe)).toMatchObject({
        fen: oracle.fen(),
        selected: null,
        legalTargets: [],
        lastMove: null,
        promotion: null,
      });
      expect(await board.read(readMovePayloads)).toEqual([]);
      await board.apply(
        dragPiece,
        square,
        square === 'e4' || square === 'e7' ? 'e5' : 'e4'
      );
      expect(await board.read(readProbe)).toMatchObject({
        fen: oracle.fen(),
        selected: null,
        legalTargets: [],
        lastMove: null,
        promotion: null,
      });
      expect(await board.read(readBoard)).toMatchObject({
        pieces: paintedPieces(oracle),
        holding: false,
      });
      expect(await board.read(readMovePayloads)).toEqual([]);
      expect(await board.until(readCompletedFeedback, { maxMs: 1000 })).toEqual(
        []
      );
    }
  }
);
