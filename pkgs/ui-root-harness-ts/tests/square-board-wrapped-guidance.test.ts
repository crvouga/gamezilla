import { expect, test } from 'bun:test';
import { boardRoomFit } from '@pkgs/game-ui-client-ts/game-board-stage/room-fit';

// regression: chess-fit-stops-at-guidance-wrap
test('a square board fits beyond its guidance wrapping to another line', () => {
  const heightAt = (width: number) => width + (width >= 325 ? 52 : 80);
  const fit = boardRoomFit({
    width: 414,
    height: 546,
    chrome: 180,
    boardWidth: 414,
    boardHeight: 466,
    allowWrappedChrome: true,
    heightAt,
  });
  expect(fit).toBe(286);
});
