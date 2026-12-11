import { expect, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { createStageFit } from '@pkgs/game-ui-client-ts/game-board-stage/stage-fit';
import { createRoot, flush } from 'solid-js';

function box(height: () => number): DOMRect {
  return new DOMRect(0, 0, 0, height());
}

// regression: board-fit-overflowing-content
test('a board fits its overflowing content rather than its shrunken flex wrapper', () => {
  const cell = document.createElement('div');
  const stage = document.createElement('div');
  const region = document.createElement('div');
  const surface = document.createElement('div');
  stage.append(region);
  region.append(surface);
  cell.style.setProperty('--game-stage-room', '1');
  Object.defineProperties(cell, {
    clientWidth: { value: 1180 },
    clientHeight: { value: 634 },
  });
  cell.getBoundingClientRect = () => box(() => 634);
  Object.defineProperty(stage, 'offsetHeight', { value: 634 });
  stage.getBoundingClientRect = () => box(() => 634);
  Object.defineProperty(region, 'offsetHeight', { value: 534 });
  region.getBoundingClientRect = () => box(() => 534);
  const width = () =>
    Number.parseFloat(stage.style.getPropertyValue('--game-board-room')) ||
    1180;
  const drawn = () => width() / 2 - 37.875;
  Object.defineProperties(surface, {
    offsetWidth: { get: width },
    offsetHeight: { get: () => Math.min(534, Math.round(drawn())) },
    scrollHeight: { get: () => Math.ceil(drawn()) },
  });
  surface.getBoundingClientRect = () => box(() => Math.min(534, drawn()));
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
    expect((fit ?? 1180) / 2 - 37.875).toBeLessThanOrEqual(534);
  } finally {
    owned.dispose();
    cell.remove();
  }
});
