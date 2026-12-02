import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { BattleshipSetupBoard } from '@libs/battleship-client-ts/battleship-setup-board';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import {
  type UiCue,
  UiCueProvider,
} from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

afterEach(() => {
  mock.restore();
});

function setupBoard(options: { listen: boolean; locked?: boolean }) {
  const [setup, setSetup] = createSignal('');
  const heard: UiCue[] = [];
  const board = () => (
    <BattleshipSetupBoard
      setup={setup()}
      side="white"
      locked={options.locked === true}
      testId="setup"
      onChange={setSetup}
    />
  );
  renderBoard(() =>
    options.listen ? (
      <UiCueProvider value={(cue) => heard.push(cue)}>{board()}</UiCueProvider>
    ) : (
      board()
    )
  );
  flush();
  return { setup, heard };
}

const cell = (id: string) => byTestId(`setup-cell-${id}`);

function windowPointer(type: string, x: number): void {
  const event = new (eventConstructor(window))(type);
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    clientX: { value: x },
    clientY: { value: 0 },
    buttons: { value: 1 },
  });
  window.dispatchEvent(event);
}

function dragShip(from: string, over: string): void {
  spyOn(document, 'elementFromPoint').mockImplementation(() => cell(over));
  fireEvent.pointerDown(cell(from), {
    pointerId: 1,
    isPrimary: true,
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  windowPointer('pointermove', 40);
  windowPointer('pointerup', 40);
  flush();
}

test('a ship dragged onto open water is set down with pick', () => {
  const { setup, heard } = setupBoard({ listen: true });
  dragShip('a1', 'c3');
  expect(setup()).toBe('fleet:carrier@c3h');
  expect(heard).toEqual(['pick']);
});

test('a ship dragged where it cannot lie is refused with warning and nothing is placed', () => {
  const { setup, heard } = setupBoard({ listen: true });
  dragShip('a1', 'j1');
  expect(setup()).toBe('');
  expect(heard).toEqual(['warning']);
});

test('the R key turns the next ship with tick', () => {
  const { heard } = setupBoard({ listen: true });
  fireEvent.keyDown(cell('b2'), { key: 'r' });
  expect(byTestId('setup-rotate').textContent).toBe('Rotate across');
  expect(heard).toEqual(['tick']);
});

test('the R key on a locked fleet turns nothing and sounds nothing', () => {
  const { heard } = setupBoard({ listen: true, locked: true });
  fireEvent.keyDown(cell('b2'), { key: 'r' });
  expect(heard).toEqual([]);
});

test('a key the grid does not use sounds nothing', () => {
  const { heard } = setupBoard({ listen: true });
  fireEvent.keyDown(cell('b2'), { key: 'x' });
  expect(heard).toEqual([]);
});

test('without a sound theme the drag still places and the key still turns', () => {
  const { setup, heard } = setupBoard({ listen: false });
  fireEvent.keyDown(cell('b2'), { key: 'r' });
  dragShip('a1', 'c3');
  expect(setup()).toBe('fleet:carrier@c3v');
  expect(heard).toEqual([]);
});
