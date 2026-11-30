import { expect, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import {
  createWholeBoardFit,
  smallestWholeBoard,
  wholeBoardFit,
} from '@pkgs/ui-root-client-ts/battleship-target-layout/whole-board-fit';
import { createRoot, flush } from 'solid-js';

function box(width: number, height: number): DOMRect {
  return { x: 0, y: 0, width, height } as DOMRect;
}

/** The 1440×844 desktop: a 534px board region, 552.125px of panels. */
function fixedStage() {
  const cell = document.createElement('div');
  const stage = document.createElement('div');
  const region = document.createElement('div');
  const content = document.createElement('div');
  const whole = document.createElement('div');
  stage.setAttribute('data-game-board-stage', '');
  region.setAttribute('data-game-board', '');
  content.setAttribute('data-game-board-content', '');
  cell.style.setProperty('--game-stage-room', '1');
  cell.append(stage);
  stage.append(region);
  region.append(content);
  content.append(whole);
  Object.defineProperty(region, 'clientHeight', { value: 534 });
  region.getBoundingClientRect = () => box(1180, 534);
  // Each panel is 570px wide; before any fit the window's guess holds the
  // board to 444px (100dvh − 25rem), which left the panels 18.125px over.
  const width = () =>
    Math.min(
      570,
      Number.parseFloat(whole.style.getPropertyValue('--whole-board-fit')) ||
        444
    );
  const drawn = () => width() + 0.125 + 108;
  whole.getBoundingClientRect = () => box(width(), width() + 0.125);
  // Ten cells across, inside 28px of coordinates and edges.
  const aim = document.createElement('button');
  aim.setAttribute('data-cell', 'A1');
  aim.getBoundingClientRect = () =>
    box((width() - 28) / 10, (width() - 28) / 10);
  whole.append(aim);
  content.getBoundingClientRect = () => box(1180, drawn());
  Object.defineProperty(content, 'scrollHeight', {
    get: () => Math.ceil(drawn()),
  });
  document.body.append(cell);
  return { cell, whole, drawn };
}

// regression: battleship-desktop-fire-below-fold
test('a whole board takes the height its fixed stage holds, so Fire stays in the room', () => {
  const { cell, whole, drawn } = fixedStage();
  const owned = createRoot((dispose) => ({
    dispose,
    fit: createWholeBoardFit(() => whole),
  }));
  try {
    flush();
    const fit = owned.fit();
    expect(fit).toBe(425);
    whole.style.setProperty('--whole-board-fit', `${fit}px`);
    expect(drawn()).toBeLessThanOrEqual(534);
    // Settled: measuring the fitted board again keeps it.
    window.dispatchEvent(new (eventConstructor(window))('resize'));
    flush();
    expect(owned.fit()).toBe(fit);
  } finally {
    owned.dispose();
    cell.remove();
  }
});

test('a whole board outside a fixed stage keeps its window-based size', () => {
  const { cell, whole } = fixedStage();
  cell.style.setProperty('--game-stage-room', '0');
  const owned = createRoot((dispose) => ({
    dispose,
    fit: createWholeBoardFit(() => whole),
  }));
  try {
    flush();
    expect(owned.fit()).toBeUndefined();
  } finally {
    owned.dispose();
    cell.remove();
  }
});

test('spare room grows the board, overflow shrinks it, never below readable', () => {
  expect(
    wholeBoardFit({ boardWidth: 444, contentHeight: 452.125, roomHeight: 534 })
  ).toBe(525);
  expect(
    wholeBoardFit({ boardWidth: 444, contentHeight: 552.125, roomHeight: 534 })
  ).toBe(425);
  expect(
    wholeBoardFit({ boardWidth: 200, contentHeight: 500, roomHeight: 100 })
  ).toBe(160);
  expect(
    wholeBoardFit({ boardWidth: 0, contentHeight: 500, roomHeight: 534 })
  ).toBeUndefined();
});

test('a whole board never narrows its cells below aiming size to fit a short room', () => {
  // 1280×800: the room fits a board of 30.6px cells; aiming needs 32px.
  const smallest = smallestWholeBoard({ boardWidth: 400, cellWidth: 37.2 });
  expect(smallest).toBe(349);
  expect(
    wholeBoardFit({
      boardWidth: 400,
      contentHeight: 556,
      roomHeight: 490,
      smallest,
    })
  ).toBe(349);
  expect(smallestWholeBoard({ boardWidth: 400, cellWidth: 0 })).toBe(160);
});
