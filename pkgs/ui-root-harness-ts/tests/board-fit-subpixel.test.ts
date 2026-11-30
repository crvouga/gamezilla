import { expect, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { createStageRoomFit } from '@pkgs/ui-root-client-ts/game-board-stage/room-fit';
import { createRoot, flush } from 'solid-js';

function box(height: () => number): DOMRect {
  return { x: 0, y: 0, width: 0, height: height() } as DOMRect;
}

// regression: board-fit-subpixel-overflow
// A board drawn 0.4px taller than its whole-pixel height read as fitting a
// room it overflowed: its bottom at 756.31px in a 756px region.
test('a board whose drawn height has a fraction still fits inside its room', () => {
  const cell = document.createElement('div');
  const stage = document.createElement('div');
  const region = document.createElement('div');
  const surface = document.createElement('div');
  stage.append(region);
  region.append(surface);
  cell.style.setProperty('--game-stage-room', '1');
  Object.defineProperties(cell, {
    clientWidth: { value: 414 },
    clientHeight: { value: 546 },
  });
  cell.getBoundingClientRect = () => box(() => 546);
  Object.defineProperty(stage, 'offsetHeight', { value: 546 });
  stage.getBoundingClientRect = () => box(() => 546);
  Object.defineProperty(region, 'offsetHeight', { value: 366 });
  region.getBoundingClientRect = () => box(() => 366);
  const width = () =>
    Number.parseFloat(stage.style.getPropertyValue('--game-board-room')) || 414;
  // The board draws 0.4px taller than wide; whole pixels round it away.
  const drawn = () => width() + 0.4;
  Object.defineProperties(surface, {
    offsetWidth: { get: width },
    offsetHeight: { get: () => Math.round(drawn()) },
  });
  surface.getBoundingClientRect = () => box(drawn);
  cell.append(stage);
  document.body.append(cell);
  const owned = createRoot((dispose) => ({
    dispose,
    fit: createStageRoomFit(
      () => stage,
      () => region,
      () => surface
    ),
  }));
  try {
    flush();
    window.dispatchEvent(new (eventConstructor(window))('resize'));
    flush();
    const fit = owned.fit();
    expect(fit).toBeDefined();
    // The room is 546 - 180 = 366px tall: the drawn board must fit in it.
    expect((fit ?? 414) + 0.4).toBeLessThanOrEqual(366);
  } finally {
    owned.dispose();
    cell.remove();
  }
});
