import { expect, test } from 'bun:test';
import { createRoot, flush } from 'solid-js';
import { createStageRoomFit } from '../src/game-board-stage/room-fit';

test('a self-fitting court bypasses computed style, and replacing it restores ordinary room fitting', async () => {
  const cell = document.createElement('div');
  const stage = document.createElement('div');
  const box = document.createElement('div');
  const surface = document.createElement('div');
  const board = document.createElement('div');
  cell.style.setProperty('--game-stage-room', '1');
  board.setAttribute('data-board-fits', 'itself');
  surface.append(board);
  box.append(surface);
  stage.append(box);
  cell.append(stage);
  document.body.append(cell);
  Object.defineProperty(cell, 'clientHeight', { value: 320 });
  Object.defineProperty(box, 'clientWidth', { value: 480 });
  Object.defineProperty(surface, 'offsetWidth', { value: 480 });
  surface.getBoundingClientRect = () => new DOMRect(0, 0, 480, 320);
  const compute = window.getComputedStyle;
  let reads = 0;
  window.getComputedStyle = (element, pseudo) => {
    if (element === cell) reads++;
    return compute.call(window, element, pseudo);
  };
  const { limit, dispose } = createRoot((stop) => ({
    limit: createStageRoomFit(
      () => stage,
      () => box,
      () => surface
    ),
    dispose: stop,
  }));
  try {
    flush();
    board.setAttribute('data-ball-x', '85');
    await Promise.resolve();
    expect(limit()).toBeUndefined();
    expect(reads).toBe(0);
    board.removeAttribute('data-board-fits');
    await Promise.resolve();
    flush();
    expect(reads).toBeGreaterThan(0);
    expect(limit()).toBe(480);
    board.setAttribute('data-board-fits', 'itself');
    await Promise.resolve();
    flush();
    expect(limit()).toBeUndefined();
  } finally {
    dispose();
    window.getComputedStyle = compute;
    cell.remove();
  }
});
