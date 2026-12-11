import { expect, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { createStageFit } from '@pkgs/game-ui-client-ts/game-board-stage/stage-fit';
import { createRoot, flush } from 'solid-js';

function box(height: () => number): DOMRect {
  return new DOMRect(0, 0, 0, height());
}

// regression: board-fit-subpixel-overflow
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
    fit: createStageFit({
      root: () => stage,
      region: () => region,
      content: () => surface,
    }),
  }));
  try {
    flush();
    window.dispatchEvent(new (eventConstructor(window))('resize'));
    flush();
    const fit = owned.fit().room;
    expect(fit).toBeDefined();
    expect((fit ?? 414) + 0.4).toBeLessThanOrEqual(366);
  } finally {
    owned.dispose();
    cell.remove();
  }
});
