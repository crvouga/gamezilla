import { expect, test } from 'bun:test';
import { BattleshipSetupBoard } from '@libs/battleship-client-ts/battleship-setup-board';
import { acceptFleet } from '@libs/battleship-shared-ts/battleship-fleet';
import { fireEvent } from '@solidjs/testing-library';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
import { byTestId, renderBoard } from './render';

function setupBoard(initial = '', locked = false) {
  const [setup, setSetup] = createSignal(initial);
  const changes: string[] = [];
  renderBoard(() => (
    <BattleshipSetupBoard
      setup={setup()}
      side="white"
      locked={locked}
      testId="setup"
      onChange={(next) => {
        changes.push(next);
        setSetup(next);
      }}
    />
  ));
  return { setup, changes };
}
const cell = (id: string) => byTestId(`setup-cell-${id}`);
const tone = (id: string) => cell(id).getAttribute('data-tone');

test('pressing a cell places the selected ship with its bow there, across by default', () => {
  const board = setupBoard();
  expect(byTestId('setup-progress').textContent).toContain(
    '0 of 5 ships placed'
  );
  fireEvent.click(cell('a1'));
  expect(board.setup()).toBe('fleet:carrier@a1h');
  for (const id of ['a1', 'b1', 'c1', 'd1', 'e1'])
    expect(tone(id)).toBe('occupied');
  expect(tone('f1')).toBe('open');
  expect(cell('a1').getAttribute('aria-label')).toBe('A1: Carrier');
  expect(cell('a1').textContent).toBe('■');
  expect(
    cell('a1').parentElement?.querySelector('[data-corner="row"]')?.textContent
  ).toBe('1');
  expect(byTestId('setup-progress').textContent).toContain(
    '1 of 5 ships placed'
  );
  expect(byTestId('setup-progress').getAttribute('aria-live')).toBe('polite');
});

test('rotate turns the next placement down, and the five ships make the canonical fleet', () => {
  const board = setupBoard();
  fireEvent.click(cell('a1'));
  fireEvent.click(byTestId('setup-rotate'));
  expect(byTestId('setup-rotate').textContent).toBe('Rotate across');
  fireEvent.click(cell('a3'));
  expect(board.setup()).toBe('fleet:carrier@a1h;battleship@a3v');
  fireEvent.click(cell('c3'));
  fireEvent.click(cell('e3'));
  fireEvent.click(cell('g3'));
  expect(board.setup()).toBe(
    'fleet:carrier@a1h;battleship@a3v;cruiser@c3v;submarine@e3v;destroyer@g3v'
  );
  expect(acceptFleet(board.setup())).toBe(board.setup());
  expect(byTestId('setup-progress').textContent).toBe(
    'All five ships placed. Your fleet is ready.'
  );
});

test('an overlapping placement is refused with its reason and leaves the fleet unchanged', () => {
  const board = setupBoard('fleet:carrier@a1h');
  fireEvent.click(cell('c1'));
  expect(board.setup()).toBe('fleet:carrier@a1h');
  expect(board.changes).toEqual([]);
  const refusal = byTestId('setup-refusal');
  expect(refusal.getAttribute('role')).toBe('alert');
  expect(refusal.textContent).toContain(
    'The Battleship cannot go there: it would overlap the Carrier.'
  );
});

test('an out-of-bounds placement is refused and leaves the fleet unchanged', () => {
  const board = setupBoard();
  fireEvent.click(cell('h1'));
  expect(board.setup()).toBe('');
  expect(board.changes).toEqual([]);
  expect(byTestId('setup-refusal').textContent).toContain(
    'it would run off the board'
  );
  fireEvent.click(cell('f1'));
  expect(board.setup()).toBe('fleet:carrier@f1h');
  expect(document.querySelector('[data-testid="setup-refusal"]')).toBeNull();
});

test('the preview marks the cells a placement would cover, and which it cannot', () => {
  setupBoard();
  fireEvent.focus(cell('b2'));
  for (const id of ['b2', 'c2', 'd2', 'e2', 'f2']) {
    expect(cell(id).getAttribute('data-emphasis')).toBe('preview');
    expect(cell(id).textContent).toBe('+');
  }
  fireEvent.focus(cell('h2'));
  for (const id of ['h2', 'i2', 'j2']) {
    expect(cell(id).getAttribute('data-emphasis')).toBe('refused');
    expect(cell(id).textContent).toBe('⊘');
  }
  expect(cell('b2').getAttribute('data-emphasis')).toBe('none');
});

// regression: battleship-preview-over-placed-ship
test('a preview over a placed ship reads as refused and the guidance says the spot is taken', () => {
  setupBoard('fleet:carrier@b2h');
  fireEvent.focus(cell('b2'));
  for (const id of ['b2', 'c2', 'd2', 'e2']) {
    expect(cell(id).getAttribute('data-emphasis')).toBe('refused');
    expect(tone(id)).toBe('alert');
    expect(cell(id).textContent).toBe('⊘');
  }
  expect(cell('b2').getAttribute('aria-label')).toBe('B2: Carrier');
  expect(tone('f2')).toBe('occupied');
  expect(byTestId('setup-guidance').textContent).toBe(
    'The Battleship cannot go there: it would overlap the Carrier. That spot is taken: choose another bow cell or rotate.'
  );
  expect(document.querySelector('[data-testid="setup-refusal"]')).toBeNull();
  fireEvent.focus(cell('b4'));
  expect(byTestId('setup-guidance').textContent).toContain(
    'Tap its first cell to place it'
  );
});

test('placing a placed ship again moves it; rotating it in place is refused off the board', () => {
  const board = setupBoard('fleet:carrier@a1h;battleship@a3h');
  fireEvent.click(byTestId('setup-ship-carrier'));
  fireEvent.click(cell('a5'));
  expect(board.setup()).toBe('fleet:carrier@a5h;battleship@a3h');
  fireEvent.click(byTestId('setup-ship-carrier'));
  fireEvent.click(byTestId('setup-rotate'));
  expect(board.setup()).toBe('fleet:carrier@a5v;battleship@a3h');
  fireEvent.click(cell('a8'));
  expect(board.setup()).toBe('fleet:carrier@a5v;battleship@a3h');
  expect(byTestId('setup-refusal').textContent).toContain('run off the board');
  fireEvent.click(byTestId('setup-remove'));
  expect(board.setup()).toBe('fleet:battleship@a3h');
});

test('the keyboard selects a cell with arrows, rotates with R and places with Enter', async () => {
  const user = userEvent.setup();
  const board = setupBoard();
  const first = cell('a1');
  expect(first.tabIndex).toBe(0);
  expect(cell('b1').tabIndex).toBe(-1);
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(cell('a2'));
  fireEvent.keyDown(cell('a2'), { key: 'ArrowRight' });
  expect(document.activeElement).toBe(cell('b2'));
  expect(cell('b2').tabIndex).toBe(0);
  fireEvent.keyDown(cell('b2'), { key: 'r' });
  expect(byTestId('setup-rotate').textContent).toBe('Rotate across');
  fireEvent.keyDown(cell('b2'), { key: 'End' });
  expect(document.activeElement).toBe(cell('j2'));
  fireEvent.keyDown(cell('j2'), { key: 'Home' });
  expect(document.activeElement).toBe(cell('a2'));
  await user.keyboard('{ArrowRight}');
  expect(document.activeElement).toBe(cell('b2'));
  await user.keyboard('{Enter}');
  expect(board.setup()).toBe('fleet:carrier@b2v');
  expect(document.activeElement).toBe(cell('b2'));
  await user.keyboard('{ArrowRight}{ArrowRight}{r}{Enter}');
  expect(board.setup()).toBe('fleet:carrier@b2v;battleship@d2h');
});

// regression: battleship-locked-editing-guidance
test('a locked setup hides editing controls and says why', () => {
  const board = setupBoard('fleet:carrier@a1h', true);
  expect(byTestId('setup-locked').textContent).toContain('locked in');
  expect(document.body.textContent).not.toContain('Tap its first cell');
  expect(document.body.textContent).not.toContain('Choose a placed ship');
  expect(cell('a5').getAttribute('aria-disabled')).toBe('true');
  expect(document.querySelector('[data-testid="setup-rotate"]')).toBeNull();
  expect(
    document.querySelector('[data-testid="setup-ship-battleship"]')
  ).toBeNull();
  expect(byTestId('setup-enlarge').hasAttribute('disabled')).toBe(false);
  fireEvent.click(cell('a5'));
  fireEvent.keyDown(cell('a5'), { key: 'r' });
  expect(board.setup()).toBe('fleet:carrier@a1h');
  expect(board.changes).toEqual([]);
});

test("the placing progress has its own id, leaving `<testId>-status` to the screen's private-setup status", () => {
  // regression: battleship-setup-status-test-id-collision
  setupBoard();
  expect(document.querySelector('[data-testid="setup-status"]')).toBeNull();
  expect(byTestId('setup-progress').getAttribute('role')).toBe('status');
});

test('enlarged completed fleet names its fields and offers repositioning instead of Select', () => {
  // regression: battleship-placement-unlabeled-complete-selection
  setupBoard(
    'fleet:carrier@a1h;battleship@a3v;cruiser@c3v;submarine@e3v;destroyer@g3v'
  );
  fireEvent.click(byTestId('setup-enlarge'));
  const board = byTestId('setup');
  expect(
    board.querySelector('button[aria-label^="Ship to place:"]')
  ).not.toBeNull();
  expect(board.textContent).toContain('Choose region');
  expect(
    board.querySelector('button[aria-label^="Ship to place:"]')?.textContent
  ).toContain('Choose a ship to reposition');
  expect(board.textContent).not.toContain('Select...');
  expect(
    board.querySelectorAll('[data-component="CellGridBoard"]').length
  ).toBe(2);
  expect(byTestId('setup-grid').closest('[inert]')).not.toBeNull();
  fireEvent.click(byTestId('setup-enlarge'));
  expect(byTestId('setup-grid').closest('[inert]')).toBeNull();
  fireEvent.click(byTestId('setup-ship-destroyer'));
  fireEvent.click(byTestId('setup-remove'));
  expect(byTestId('setup-progress').textContent).toContain('4 of 5');
});

test('moving a placement preview retains the mounted fleet', () => {
  setupBoard('fleet:carrier@a1h');
  const carrier = () => document.querySelector('[data-ship-class="carrier"]');
  const original = carrier();
  expect(original).toBeTruthy();
  fireEvent.focus(cell('b2'));
  expect(cell('b2').getAttribute('data-emphasis')).toBe('preview');
  expect(carrier()).toBe(original);
  fireEvent.focus(cell('c1'));
  expect(cell('c1').getAttribute('data-emphasis')).toBe('refused');
  expect(carrier()).toBe(original);
});
