import { expect, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { createStageFit } from '@pkgs/game-ui-client-ts/game-board-stage/stage-fit';
import { createRoot, flush } from 'solid-js';

// regression: board-fit-rigid-after-content-change
test('a board can fit again after its guidance grows at a narrowed width', () => {
  const cell = document.createElement('div');
  const stage = document.createElement('div');
  const region = document.createElement('div');
  const surface = document.createElement('div');
  cell.append(stage);
  stage.append(region);
  region.append(surface);
  document.body.append(cell);
  cell.style.setProperty('--game-stage-room', '1');
  let guidance = 52;
  const width = () =>
    Number.parseFloat(stage.style.getPropertyValue('--game-board-room')) || 414;
  Object.defineProperties(cell, {
    clientWidth: { get: () => 414 },
    clientHeight: { get: () => 546 },
  });
  Object.defineProperty(stage, 'offsetHeight', { get: () => 546 });
  Object.defineProperty(region, 'offsetHeight', { get: () => 366 });
  Object.defineProperties(surface, {
    offsetWidth: { get: width },
    offsetHeight: { get: () => width() + guidance },
  });
  const owned = createRoot((dispose) => ({
    dispose,
    fit: createStageFit({
      root: () => stage,
      region: () => region,
      content: () => surface,
    }),
  }));
  try {
    flush();
    const first = owned.fit().room;
    expect(first).toBeDefined();
    stage.style.setProperty('--game-board-room', `${first}px`);
    guidance = 466 - width();
    window.dispatchEvent(new (eventConstructor(window))('resize'));
    flush();
    stage.style.removeProperty('--game-board-room');
    guidance = 52;
    window.dispatchEvent(new (eventConstructor(window))('resize'));
    flush();
    expect(owned.fit().room).toBeDefined();
    expect(owned.fit().room).toBeLessThanOrEqual(314);
  } finally {
    owned.dispose();
    cell.remove();
  }
});
