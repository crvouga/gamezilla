/**
 * Every legal move by every gesture, kept apart from the rest of the
 * move-emission contract so the two run side by side (`test:contract:0`).
 */
import { expect, test } from 'bun:test';
import {
  boardSystem,
  movePiece,
  readBoard,
  readProbe,
  setupBoard,
} from '@pkgs/chess-board-root-harness-ts/chess-board';
import {
  choosePromotion,
  dragPiece,
} from '@pkgs/chess-board-root-harness-ts/interaction-actions';
import {
  readAnnouncement,
  readCompletedFeedback,
  readMovePayloads,
} from '@pkgs/chess-board-root-harness-ts/interaction-reads';
import { Chess } from 'chess.js';
import {
  EMISSION_CASES,
  PROMOTION_CHOICES,
} from './move-emission-contract-fixtures';
import { paintedPieces, payloadOf } from './move-emission-oracle';

test.each(EMISSION_CASES)(
  '$name emits exactly the complete public move payload and canonical FEN',
  async (entry) => {
    await using board = await boardSystem.run({ seed: 424242 });
    const input = entry.position;
    const oracle = new Chess(input.fen);
    const expected = payloadOf(
      oracle.move({
        from: input.from,
        to: input.to,
        ...(input.promotion === undefined
          ? {}
          : { promotion: input.promotion }),
      })
    );
    await board.apply(setupBoard, {
      fen: input.fen,
      animations: false,
      orientation: input.orientation ?? 'white',
    });
    const target = input.inputTo ?? input.to;
    if (entry.gesture === 'drag')
      await board.apply(dragPiece, input.from, target);
    else
      await board.apply(
        movePiece,
        input.from,
        target,
        entry.gesture === 'keyboard'
      );
    if (input.promotion !== undefined) {
      expect(await board.read(readMovePayloads)).toEqual([]);
      expect((await board.read(readProbe)).promotion).toEqual({
        from: input.from,
        to: input.to,
        color: new Chess(input.fen).turn(),
      });
      await board.apply(choosePromotion, PROMOTION_CHOICES[input.promotion]);
    }
    expect(await board.read(readMovePayloads)).toEqual([expected]);
    expect(await board.read(readProbe)).toMatchObject({
      fen: oracle.fen(),
      lastMove: { from: input.from, to: input.to },
    });
    expect((await board.read(readBoard)).pieces).toEqual(paintedPieces(oracle));
    if (input.announcement !== undefined)
      expect(await board.read(readAnnouncement)).toBe(input.announcement);
    await board.until(readCompletedFeedback, { maxMs: 1000 });
    expect(await board.read(readMovePayloads)).toEqual([expected]);
  }
);
