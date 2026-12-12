import { expect, test } from 'bun:test';
import {
  boardRoomFit,
  boardRoomLimit,
  createBoardRoomFitter,
} from '../src/game-board-stage/room-fit';

// regression: chess-fixed-stage-board-below-playable
test('a chess board in a 320 x 640 room stays large enough to take moves', () => {
  expect(
    boardRoomLimit({
      width: 320,
      height: 393,
      chrome: 120,
      boardWidth: 320,
      boardHeight: 456,
    })
  ).toBeGreaterThanOrEqual(196 + 2 * 2);
});

// regression: quoridor-fixed-stage-narrows-precision-board
test('a board whose tools wrap when narrowed keeps its width', () => {
  const quoridor = {
    width: 390,
    height: 589,
    chrome: 160,
    boardWidth: 390,
    boardHeight: 477,
  };
  const measured = new Map([
    [350, 464],
    [323, 485],
  ]);
  const heightAt = (width: number) => {
    const height = measured.get(width);
    if (height === undefined) throw new Error(`unmeasured ${width}`);
    return height;
  };
  expect(boardRoomLimit(quoridor)).toBe(350);
  expect(boardRoomFit({ ...quoridor, heightAt })).toBeUndefined();
});

test('a board that redraws in the same room is not laid out again', () => {
  const fit = createBoardRoomFitter();
  const room = {
    width: 320,
    height: 360,
    chrome: 51,
    boardWidth: 320,
    boardHeight: 431,
  };
  let tries = 0;
  const heightAt = (width: number) => {
    tries++;
    return Math.round(width * 1.21 + 44);
  };
  const first = fit({ ...room, heightAt });
  const measured = tries;
  expect(measured).toBeGreaterThan(0);
  expect(fit({ ...room, heightAt })).toBe(first);
  expect(tries).toBe(measured);
  fit({ ...room, height: 340, heightAt });
  expect(tries).toBeGreaterThan(measured);
});

// regression: full-disc-board-fit-gives-up
test('a board a pixel narrower at the same height still narrows to fit', () => {
  const room = {
    width: 390,
    height: 504,
    chrome: 160,
    boardWidth: 390,
    boardHeight: 399,
    smallest: 128,
  };
  const measured = new Map([
    [336, 353],
    [327, 345],
    [326, 345],
    [322, 341],
  ]);
  const heightAt = (width: number) => {
    const height = measured.get(width);
    if (height === undefined) throw new Error(`unmeasured ${width}`);
    return height;
  };
  expect(boardRoomFit({ ...room, heightAt })).toBe(322);
});

// regression: square-board-a-pixel-short-is-clipped
test('a square board a pixel short of its room takes the pixel, so centring leaves no half', () => {
  expect(
    boardRoomLimit({
      width: 879,
      height: 730,
      chrome: 0,
      boardWidth: 729,
      boardHeight: 729,
    })
  ).toBe(730);
});
