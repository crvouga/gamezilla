import { expect, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { createStageFit } from '@pkgs/game-ui-client-ts/game-board-stage/stage-fit';
import { createRoot, flush } from 'solid-js';

// regression: board-fit-before-stage-attachment
test('a stage whose refs arrive before attachment fits once its room exists', () => {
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
  Object.defineProperty(stage, 'offsetHeight', { value: 546 });
  Object.defineProperty(region, 'offsetHeight', { value: 366 });
  const width = () =>
    Number.parseFloat(stage.style.getPropertyValue('--game-board-room')) || 414;
  Object.defineProperties(surface, {
    offsetWidth: { get: width },
    offsetHeight: { get: () => width() + 52 },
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
    expect(owned.fit().room).toBeUndefined();
    cell.append(stage);
    document.body.append(cell);
    window.dispatchEvent(new (eventConstructor(window))('resize'));
    flush();
    expect(owned.fit().room).toBeDefined();
    expect(owned.fit().room).toBeLessThanOrEqual(314);
  } finally {
    owned.dispose();
    cell.remove();
  }
});
