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
  expect(byTestId('setup-guidance').textContent).toContain('down');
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

test('a cancelling second contact discards a hull drag and both clicks', () => {
  const { setup } = setupBoard({ listen: false });
  fireEvent.click(cell('a1'));
  spyOn(document, 'elementFromPoint').mockImplementation(() => cell('c3'));
  fireEvent.pointerDown(cell('b1'), {
    pointerId: 1,
    button: 0,
    clientX: 0,
    clientY: 0,
  });
  windowPointer('pointermove', 40);
  fireEvent.pointerDown(cell('g7'), {
    pointerId: 2,
    button: 0,
    clientX: 80,
    clientY: 80,
  });
  windowPointer('pointercancel', 40);
  fireEvent.click(cell('b1'), { detail: 1 });
  expect(setup()).toBe('fleet:carrier@a1h');
  expect(document.querySelector('[data-ship-state="preview"]')).toBeNull();
});

test('a drag preserves the grabbed segment and suppresses release rotation', () => {
  const { setup } = setupBoard({ listen: false });
  fireEvent.click(cell('a1'));
  dragShip('b1', 'e5');
  fireEvent.click(cell('e5'), { detail: 1 });
  expect(setup()).toBe('fleet:carrier@d5h');
});

test('a second finger entering from outside cannot turn a ship or block the next tap', () => {
  const { setup } = setupBoard({ listen: false });
  fireEvent.click(cell('a1'));
  const segment = cell('b1');
  for (const isPrimary of [false, true]) {
    const contact = {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary,
      button: 0,
      clientX: 0,
      clientY: 0,
    };
    fireEvent.pointerDown(segment, contact);
    windowPointer('pointerup', 0);
    fireEvent.click(segment, { detail: 1 });
    expect(setup()).toBe(isPrimary ? 'fleet:carrier@a1v' : 'fleet:carrier@a1h');
  }
});

test('choosing a reserve ship cues once and a second tap turns it without selecting again', () => {
  const { heard } = setupBoard({ listen: true });
  const ship = () => byTestId('setup-ship-cruiser');
  fireEvent.click(ship());
  expect(ship()).toHaveAttribute('data-orientation', 'h');
  expect(heard).toEqual(['choose']);
  fireEvent.click(ship());
  expect(ship()).toHaveAttribute('data-orientation', 'v');
  expect(heard).toEqual(['choose']);
});
