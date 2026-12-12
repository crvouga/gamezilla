import { afterEach, expect, test } from 'bun:test';
import { PaddleCourt } from '@pkgs/game-board-ui-client-ts/paddle-court';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';

import { createAgent } from '@ui-sdk/solid/agent';

afterEach(cleanup);

function court(controlled: ('first' | 'second')[] = ['first', 'second']) {
  const directions: unknown[] = [];
  const targets: unknown[] = [];
  const view = render(() => (
    <PaddleCourt
      width={1200}
      height={800}
      controlled={controlled}
      enabled={true}
      label="Pong court"
      instructionsId="court-help"
      testId="court"
      paddles={[
        { side: 'first', x: 64, y: 400, width: 18, height: 144 },
        { side: 'second', x: 1136, y: 400, width: 18, height: 144 },
      ]}
      ball={{ x: 600, y: 400, size: 20 }}
      onDirection={(side, direction) => directions.push([side, direction])}
      onTarget={(side, target) => targets.push([side, target])}
      onRelease={() => {}}
    />
  ));
  const element = view.getByRole('application');
  element.setPointerCapture = () => undefined;
  return { ...view, element, directions, targets };
}

test('focused court keys control separate paddles and release on blur', () => {
  const view = court();
  fireEvent.keyDown(view.element, { key: 'w' });
  fireEvent.keyDown(view.element, { key: 'ArrowDown' });
  fireEvent.keyUp(view.element, { key: 'w' });
  expect(view.directions).toEqual([
    ['first', -1],
    ['second', 1],
    ['first', 0],
  ]);
  fireEvent.blur(view.element);
  expect(view.directions.slice(-2)).toEqual([
    ['first', 0],
    ['second', 0],
  ]);
  expect(view.element.querySelector('svg')?.getAttribute('viewBox')).toBe(
    '0 0 1200 800'
  );
});

test('a single player can use arrow keys on either side without moving the opponent', () => {
  const view = court(['first']);
  fireEvent.keyDown(view.element, { key: 'ArrowUp' });
  fireEvent.keyDown(view.element, { key: 's' });
  fireEvent.keyUp(view.element, { key: 'ArrowUp' });
  expect(view.directions).toEqual([
    ['first', -1],
    ['first', 0],
    ['first', 1],
  ]);
  fireEvent.keyDown(view.element, { key: 'ArrowDown', ctrlKey: true });
  expect(view.directions).toHaveLength(3);
});

test('simultaneous touches stay assigned to their own side and cancellation stops movement', () => {
  const view = court();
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
  fireEvent.pointerDown(view.element, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: 100,
    clientY: 100,
  });
  fireEvent.pointerDown(view.element, {
    pointerId: 2,
    pointerType: 'touch',
    clientX: 500,
    clientY: 300,
  });
  fireEvent.pointerMove(view.element, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: 500,
    clientY: 500,
  });
  expect(view.targets).toEqual([
    ['first', 0.25],
    ['second', 0.75],
    ['first', 1],
  ]);
  fireEvent.pointerCancel(view.element, { pointerId: 1 });
  expect(view.directions.at(-1)).toEqual(['first', 0]);
});

// regression: pong-second-touch-steals-paddle
test('a second contact cannot steer or release an already held paddle', () => {
  const view = court(['first']);
  view.element.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
  const touch = (pointerId: number, clientY: number) => ({
    pointerId,
    clientY,
    pointerType: 'touch',
    clientX: 100,
  });
  fireEvent.pointerDown(view.element, touch(1, 100));
  fireEvent.pointerDown(view.element, touch(2, 300));
  fireEvent.pointerCancel(view.element, touch(2, 300));
  fireEvent.pointerMove(view.element, touch(1, 200));
  expect(view.targets).toEqual([
    ['first', 0.25],
    ['first', 0.5],
  ]);
  expect(view.directions).toEqual([]);
  fireEvent.pointerCancel(view.element, touch(1, 200));
  expect(view.directions).toEqual([['first', 0]]);
});

test('a spectator cannot focus controls, move either paddle or capture scrolling', () => {
  const view = court([]);
  fireEvent.keyDown(view.element, { key: 'w' });
  fireEvent.pointerDown(view.element, {
    pointerId: 1,
    pointerType: 'touch',
    clientX: 100,
    clientY: 100,
  });
  expect(view.element.tabIndex).toBe(-1);
  expect(view.element.dataset['interactive']).toBe('false');
  expect(view.directions).toEqual([]);
  expect(view.targets).toEqual([]);
});

test('the agent moves and releases the local paddle and aims at a court position', async () => {
  const view = court(['second']);
  const agent = createAgent();
  const act = (action: string, ...args: (string | number)[]) =>
    agent.act({ steps: [{ ref: 'Pong court', action, args }] });
  expect((await act('moveUp', 'second')).error?.message).toBeUndefined();
  expect((await act('moveDown', 'second')).error?.message).toBeUndefined();
  expect((await act('stop', 'second')).error?.message).toBeUndefined();
  expect(
    (await act('setTargetFraction', 'second', 0.375)).error?.message
  ).toBeUndefined();
  expect((await act('moveUp', 'first')).error).toBeDefined();
  expect((await act('setTargetFraction', 'second', 2)).error).toBeDefined();
  expect(view.directions).toEqual([
    ['second', -1],
    ['second', 1],
    ['second', 0],
  ]);
  expect(view.targets).toEqual([['second', 0.375]]);
});

test('one read on contact, fresh coordinates after resize, one stop on capture loss', () => {
  const view = court();
  let height = 400;
  let reads = 0;
  view.element.getBoundingClientRect = () => {
    reads++;
    return new DOMRect(10, 20, 600, height);
  };
  const contact = {
    pointerType: 'touch',
    pointerId: 9,
    clientX: 70,
    clientY: 120,
  };
  fireEvent.pointerDown(view.element, contact);
  expect(reads).toBe(1);
  height = 200;
  fireEvent.pointerMove(view.element, { ...contact, clientX: 540 });
  expect(view.targets).toEqual([
    ['first', 0.25],
    ['first', 0.5],
  ]);
  fireEvent.lostPointerCapture(view.element, contact);
  fireEvent.pointerUp(view.element, contact);
  expect(view.directions).toEqual([['first', 0]]);
  expect(view.element.dataset['heldFirst']).toBe('false');
});

test('a modifier pressed during movement cannot strand a held key', () => {
  const view = court();
  fireEvent.keyDown(view.element, { key: 'w' });
  fireEvent.keyUp(view.element, { key: 'w', ctrlKey: true });
  expect(view.directions).toEqual([
    ['first', -1],
    ['first', 0],
  ]);
});

test('grabbing the bottom of the paddle keeps the finger offset when moving', () => {
  const view = court();
  view.element.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
  const pointer = {
    pointerId: 4,
    pointerType: 'touch',
    clientX: 46,
    clientY: 233,
  };
  fireEvent.pointerDown(view.element, pointer);
  fireEvent.pointerMove(view.element, { ...pointer, clientY: 273 });
  expect(view.targets).toEqual([
    ['first', 0.5],
    ['first', 0.6],
  ]);
  fireEvent.pointerUp(view.element, { ...pointer, clientY: 273 });
  expect(view.directions).toEqual([['first', 0]]);
});

test('a court tap leaves a target to reach, cancellation stops it', () => {
  const view = court(['first']);
  view.element.getBoundingClientRect = () => new DOMRect(0, 0, 600, 400);
  const point = {
    pointerId: 2,
    pointerType: 'touch',
    clientX: 240,
    clientY: 40,
  };
  fireEvent.pointerDown(view.element, point);
  fireEvent.pointerUp(view.element, point);
  expect(view.targets).toEqual([['first', 0.1]]);
  expect(view.directions).toEqual([]);
  fireEvent.pointerDown(view.element, point);
  fireEvent.pointerCancel(view.element, point);
  expect(view.directions).toEqual([['first', 0]]);
});
