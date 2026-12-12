import { afterEach, expect, test } from 'bun:test';
import {
  LARGE_HEAD_SCALE,
  TrailArena,
  type TrailOverlay,
  type TrailRider,
} from '@pkgs/game-board-ui-client-ts/trail-arena';
import { trailShapes } from '@pkgs/game-board-ui-client-ts/trail-arena/geometry';
import { GameSeatSwatch } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import { GameTile } from '@pkgs/game-ui-client-ts/game-tile';
import { TRAIL_PALETTE } from '@pkgs/game-ui-client-ts/game-tile/puzzle-art';
import { cleanup, fireEvent, render, screen } from '@solidjs/testing-library';
import { createAgent } from '@ui-sdk/solid/agent';
import { createSignal, For, flush } from 'solid-js';

afterEach(cleanup);

const WIDTH = 6;
const HEIGHT = 4;
const CELLS = ['000...', '0...1.', '......', '1.....'].join('');

function rider(
  index: 0 | 1 | 2 | 3,
  controlSlot: 0 | 1 | null,
  alive = true
): TrailRider {
  return {
    index,
    x: index + 1,
    y: 2,
    heading: index === 0 ? 'right' : 'left',
    alive,
    mark: 'CENV'.charAt(index),
    controlSlot,
    label: `Rider ${index}`,
  };
}

function arena(options: {
  riders: readonly TrailRider[];
  enabled?: boolean;
  overlay?: TrailOverlay | undefined;
  heads?: 'regular' | 'large';
  round?: number;
  camera?: 'follow' | 'arena';
}) {
  const directions: unknown[] = [];
  const view = render(() => (
    <TrailArena
      width={WIDTH}
      height={HEIGHT}
      cells={CELLS}
      riders={options.riders}
      crashes={[{ index: 1, x: 2, y: 2 }]}
      overlay={options.overlay}
      heads={options.heads}
      round={options.round}
      camera={options.camera}
      enabled={options.enabled ?? true}
      label="Light cycles arena"
      instructionsId="arena-help"
      testId="arena"
      onDirection={(heading, slot) => directions.push([heading, slot])}
    />
  ));
  const element = view.getByRole('application');
  element.setPointerCapture = () => undefined;
  return { ...view, element, directions };
}

test('riders, trails and crashes expose their state as data attributes', () => {
  const view = arena({ riders: [rider(0, 0), rider(1, null, false)] });
  expect(view.element.dataset['component']).toBe('TrailArena');
  expect(view.element.dataset['testid']).toBe('arena');
  const first = view.getByTestId('arena-rider-0');
  expect(first.dataset['x']).toBe('1');
  expect(first.dataset['y']).toBe('2');
  expect(first.dataset['heading']).toBe('right');
  expect(first.dataset['alive']).toBe('true');
  expect(first.dataset['controlled']).toBe('true');
  expect(first.dataset['trailCount']).toBe('4');
  expect(first.textContent).toContain('C');
  const second = view.getByTestId('arena-rider-1');
  expect(second.dataset['alive']).toBe('false');
  expect(second.dataset['trailCount']).toBe('2');
  expect(view.getByTestId('arena-trail-0').getAttribute('d')).toBe(
    'M0 0h3v1h-3zM0 1h1v1h-1z'
  );
  expect(view.getByTestId('arena-trail-1').dataset['trailCount']).toBe('2');
  expect(view.getByTestId('arena-trail-2').hasAttribute('d')).toBe(false);
  const crash = view.getByTestId('arena-crash-1');
  expect([crash.dataset['x'], crash.dataset['y']]).toEqual(['2', '2']);
});

test('the viewBox is fixed in cells and each rider has its own trail pattern', () => {
  const view = arena({ riders: [rider(0, null)] });
  const svg = view.getByTestId('arena-drawing');
  expect(svg.getAttribute('viewBox')).toBe('-1.5 -1.5 9 7');
  expect(svg.getAttribute('aria-hidden')).toBe('true');
  const fills = [0, 1, 2, 3].map((index) =>
    view.getByTestId(`arena-trail-${index}`).getAttribute('fill')
  );
  expect(new Set(fills).size).toBe(4);
  for (const fill of fills) {
    const id = /^url\(#(.+)\)$/.exec(fill ?? '')?.[1] ?? '';
    expect(view.container.querySelector(`pattern[id="${id}"]`)).not.toBeNull();
  }
});

test('a single steered rider takes both arrows and WASD, and repeats are ignored', () => {
  const view = arena({ riders: [rider(0, null), rider(1, 0)] });
  expect(view.element.tabIndex).toBe(0);
  const up = fireEvent.keyDown(view.element, { key: 'ArrowUp' });
  fireEvent.keyDown(view.element, { key: 'a' });
  fireEvent.keyDown(view.element, { key: 'ArrowUp', repeat: true });
  fireEvent.keyDown(view.element, { key: 'ArrowDown', ctrlKey: true });
  const other = fireEvent.keyDown(view.element, { key: 'x' });
  expect(up).toBe(false);
  expect(other).toBe(true);
  expect(view.directions).toEqual([
    ['up', 0],
    ['left', 0],
  ]);
});

test('two riders on one keyboard: arrows steer slot 0 and WASD steers slot 1', () => {
  const view = arena({ riders: [rider(0, 0), rider(1, 1)] });
  fireEvent.keyDown(view.element, { key: 'ArrowLeft' });
  fireEvent.keyDown(view.element, { key: 'W' });
  fireEvent.keyDown(view.element, { key: 'd' });
  fireEvent.keyDown(view.element, { key: 'z', code: 'KeyW' });
  fireEvent.keyDown(view.element, { key: 'ArrowDown' });
  expect(view.directions).toEqual([
    ['left', 0],
    ['up', 1],
    ['right', 1],
    ['up', 1],
    ['down', 0],
  ]);
});

test('a swipe steers the rider on its side once it travels far enough', () => {
  const view = arena({ riders: [rider(0, 0), rider(1, 1)] });
  view.element.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 600,
    bottom: 400,
    width: 600,
    height: 400,
    toJSON: () => ({}),
  });
  const touch = { pointerType: 'touch' };
  fireEvent.pointerDown(view.element, {
    ...touch,
    pointerId: 1,
    clientX: 100,
    clientY: 100,
  });
  fireEvent.pointerDown(view.element, {
    ...touch,
    pointerId: 2,
    clientX: 500,
    clientY: 100,
  });
  fireEvent.pointerMove(view.element, {
    ...touch,
    pointerId: 1,
    clientX: 110,
    clientY: 100,
  });
  fireEvent.pointerMove(view.element, {
    ...touch,
    pointerId: 1,
    clientX: 100,
    clientY: 140,
  });
  fireEvent.pointerMove(view.element, {
    ...touch,
    pointerId: 2,
    clientX: 460,
    clientY: 105,
  });
  fireEvent.pointerUp(view.element, { ...touch, pointerId: 1 });
  fireEvent.pointerMove(view.element, {
    ...touch,
    pointerId: 1,
    clientX: 100,
    clientY: 300,
  });
  expect(view.directions).toEqual([
    ['down', 1],
    ['left', 0],
  ]);
});

// regression: light-cycles-mouse-click-to-focus-steers
test('a mouse click only takes focus, while a finger tap turns toward itself', () => {
  const view = arena({ riders: [rider(0, 0)], round: 1, camera: 'arena' });
  const head = view.getByTestId('arena-rider-0');
  head.getBoundingClientRect = () => new DOMRect(100, 100, 20, 20);
  const below = { pointerId: 1, button: 0, clientX: 110, clientY: 260 };
  fireEvent.pointerDown(view.element, { ...below, pointerType: 'mouse' });
  fireEvent.pointerUp(view.element, { ...below, pointerType: 'mouse' });
  expect(view.directions).toEqual([]);
  fireEvent.pointerDown(view.element, { ...below, pointerType: 'touch' });
  fireEvent.pointerUp(view.element, { ...below, pointerType: 'touch' });
  expect(view.directions).toEqual([['down', 0]]);
});

// regression: light-cycles-follow-camera-reports-riders-cut-off
test('only a following camera declares the drawing as panned', () => {
  for (const camera of ['follow', 'arena'] as const) {
    const view = arena({ riders: [rider(0, 0)], round: 1, camera });
    expect(
      view.getByTestId('arena-drawing').hasAttribute('data-pannable')
    ).toBe(camera === 'follow');
    cleanup();
  }
});

test('a watched or disabled arena cannot be focused, steered or capture scrolling', () => {
  for (const view of [
    arena({ riders: [rider(0, null), rider(1, null)] }),
    arena({ riders: [rider(0, 0)], enabled: false }),
  ]) {
    const handled = fireEvent.keyDown(view.element, { key: 'ArrowUp' });
    fireEvent.pointerDown(view.element, {
      pointerId: 1,
      pointerType: 'touch',
      clientX: 0,
      clientY: 0,
    });
    fireEvent.pointerMove(view.element, {
      pointerId: 1,
      pointerType: 'touch',
      clientX: 0,
      clientY: 80,
    });
    expect(handled).toBe(true);
    expect(view.element.tabIndex).toBe(-1);
    expect(view.element.dataset['interactive']).toBe('false');
    expect(view.directions).toEqual([]);
    cleanup();
  }
});

test('the arena is named and described, and the overlay is announced in place', () => {
  const [overlay, setOverlay] = createSignal<TrailOverlay | undefined>();
  const directions: unknown[] = [];
  const view = render(() => (
    <TrailArena
      width={WIDTH}
      height={HEIGHT}
      cells={CELLS}
      riders={[rider(0, 0)]}
      crashes={[]}
      overlay={overlay()}
      enabled={true}
      label="Light cycles arena"
      instructionsId="arena-help"
      testId="arena"
      onDirection={(heading, slot) => directions.push([heading, slot])}
    />
  ));
  const element = view.getByRole('application', { name: 'Light cycles arena' });
  expect(element.getAttribute('aria-describedby')).toBe('arena-help');
  const status = view.getByRole('status');
  expect(status.textContent).toBe('');
  setOverlay({ title: '3', detail: 'Round 2' });
  flush();
  expect(status.textContent).toBe('3Round 2');
  setOverlay({ title: 'Comet wins the round' });
  flush();
  expect(status.textContent).toBe('Comet wins the round');
  expect(view.getByTestId('arena-overlay').dataset['open']).toBe('true');
});

// regression: light-cycles-crash-cross-hides-rider-letter
test("a crash badge sits beside the crashed rider's letter, never over it", () => {
  for (const heads of ['regular', 'large'] as const) {
    const view = arena({
      riders: [rider(0, 0), rider(1, null, false)],
      heads,
    });
    const centre = (testId: string) => {
      const match = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(
        view.getByTestId(testId).getAttribute('transform') ?? ''
      );
      return [Number(match?.[1]), Number(match?.[2])] as const;
    };
    const scale = heads === 'large' ? LARGE_HEAD_SCALE : 1;
    const head = centre('arena-rider-1');
    const crash = centre('arena-crash-1');
    const corners = (
      view
        .getByTestId('arena-crash-1')
        .querySelector('path')
        ?.getAttribute('d') ?? ''
    )
      .match(/-?\d+(?:\.\d+)?/g)
      ?.map((value) => Math.abs(Number(value))) ?? [Number.NaN];
    const badge = Math.max(...corners);
    const clearance =
      Math.hypot(crash[0] - head[0], crash[1] - head[1]) - badge * scale;
    expect(clearance).toBeGreaterThan(0.65 * scale);
    view.unmount();
  }
});

test('the agent steers each living local rider by name even when its input slot comes first', async () => {
  const view = arena({
    riders: [rider(0, 1), rider(1, 0), rider(2, null), rider(3, null, false)],
  });
  const agent = createAgent();
  const turn = (choice: string) =>
    agent.act({
      steps: [{ ref: 'Light cycles arena', action: 'steer', args: [choice] }],
    });
  expect((await turn('Rider 1 left')).error?.message).toBeUndefined();
  expect((await turn('Rider 0 down')).error?.message).toBeUndefined();
  expect((await turn('Rider 2 left')).error).toBeDefined();
  expect(view.directions).toEqual([
    ['left', 0],
    ['down', 1],
  ]);
});

test('short chained turns reject jitter and end on cancellation', () => {
  const view = arena({ riders: [rider(0, 0)] });
  const pointer = (clientX: number, clientY: number) => ({
    pointerType: 'touch',
    pointerId: 7,
    clientX,
    clientY,
  });
  fireEvent.pointerDown(view.element, pointer(100, 100));
  fireEvent.pointerMove(view.element, pointer(105, 86));
  expect(view.directions).toEqual([]);
  fireEvent.pointerMove(view.element, pointer(100, 84));
  fireEvent.pointerMove(view.element, pointer(100, 68));
  fireEvent.pointerMove(view.element, pointer(84, 68));
  fireEvent.pointerCancel(view.element, pointer(84, 68));
  fireEvent.pointerMove(view.element, pointer(84, 104));
  expect(view.directions).toEqual([
    ['up', 0],
    ['left', 0],
  ]);
});

test('blur abandons the current steering drag', () => {
  const view = arena({ riders: [rider(0, 0)] });
  const down = {
    pointerType: 'mouse',
    pointerId: 3,
    clientX: 20,
    clientY: 40,
    button: 0,
  };
  fireEvent.pointerDown(view.element, down);
  fireEvent.blur(view.element);
  fireEvent.pointerMove(view.element, { ...down, clientX: 70 });
  expect(view.directions).toEqual([]);
});

test('vertical runs stop at gaps, width changes and rider boundaries', () => {
  const rows = ['0.1', '0.1', '001', '..0', '0.0'];
  expect(trailShapes(rows.join(''), 3, rows.length).slice(0, 2)).toEqual([
    { count: 7, d: 'M0 0h1v2h-1zM0 2h2v1h-2zM2 3h1v2h-1zM0 4h1v1h-1z' },
    { count: 3, d: 'M2 0h1v3h-1z' },
  ]);
});

test("a trail paint's swatch matches its rider's trail token", () => {
  const surface = arena({ riders: [rider(0, 0), rider(1, null)] }).element;
  const paints = [
    'trail-one',
    'trail-two',
    'trail-three',
    'trail-four',
  ] as const;
  render(() => (
    <For each={paints}>
      {(paint) => (
        <GameSeatSwatch
          look={{ color: paint, mark: 'C' }}
          dataSet={{ testid: paint }}
        />
      )}
    </For>
  ));
  paints.forEach((paint, rider) => {
    const fill = surface
      .querySelector(`pattern[data-rider="${rider}"] rect`)
      ?.getAttribute('fill');
    expect(fill).toBe(TRAIL_PALETTE.riders[rider]);
    const token = fill?.match(/light-cycles-([a-z]+)\)/)?.[1];
    expect(token).toBeDefined();
    expect(screen.getByTestId(paint).className).toContain(
      `bg-game-light-cycles-${token ?? ''}`
    );
  });
});

test('picker and arena share both pilot hulls and the striped trail', () => {
  const surface = arena({ riders: [rider(0, 0), rider(1, null)] }).element;
  const tile = render(() => <GameTile motif="trails" />).container;
  for (const paint of TRAIL_PALETTE.riders.slice(0, 2)) {
    const hull = (root: Element) =>
      root.querySelector(`g[fill="${paint}"] path`)?.getAttribute('d');
    expect(hull(tile)).toBeTruthy();
    expect(hull(tile)).toBe(hull(surface));
  }
  const stripe = (root: Element) =>
    root.querySelector('pattern[data-rider="1"] path')?.getAttribute('d');
  expect(stripe(tile)).toBeTruthy();
  expect(stripe(tile)).toBe(stripe(surface));
});
