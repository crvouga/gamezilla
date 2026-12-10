import { expect, test } from 'bun:test';
import {
  BattleshipBoard,
  LOCK_ON_MS,
} from '@libs/battleship-client-ts/battleship-board';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { fireEvent } from '@solidjs/testing-library';
import userEvent from '@testing-library/user-event';
import { createSignal, flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

const fleet =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';

function mount(position = encodeBattleshipPosition([])) {
  const actions: string[] = [];
  const view = renderBoard(() => (
    <SurfaceStackProvider>
      <BattleshipBoard
        position={position}
        orientation="white"
        interactive
        sound={false}
        syncKey={0}
        setup={fleet}
        hand={null}
        committed={[]}
        commitment={null}
        testId="precision"
        onAction={(cell) => actions.push(cell)}
      />
    </SurfaceStackProvider>
  ));
  return { actions, clock: view.clock };
}

test('a mistaken edge target can be corrected before spending the shot', () => {
  // regression: battleship-touch-spends-mistarget
  // regression: battleship-confirmation-label-empty
  const { actions, clock } = mount();
  fireEvent.click(byTestId('precision-target-j9'));
  clock.advance(LOCK_ON_MS - 1);
  expect(actions).toEqual([]);
  fireEvent.click(byTestId('precision-target-j10'));
  flush();
  expect(byTestId('precision-lock-on').textContent).toContain('Locking on J10');
  clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['j10']);
});

test('switching to your own fleet while locked on calls the shot off', () => {
  const { actions, clock } = mount();
  fireEvent.click(byTestId('precision-target-j10'));
  fireEvent.click(byTestId('precision-view-own'));
  clock.advance(LOCK_ON_MS);
  expect(actions).toEqual([]);
  fireEvent.click(byTestId('precision-view-target'));
  flush();
  expect(byTestId('precision-hint').textContent).toContain(
    'Tap a cell to fire'
  );
});

test('the keyboard locks on with Enter, and Enter again before it fires cancels', async () => {
  // regression: battleship-working-confirmation-keyboard-order
  const { actions, clock } = mount();
  const cell = byTestId('precision-target-a1');
  cell.focus();
  const user = userEvent.setup({ delay: null });
  await user.keyboard('{Enter}');
  expect(actions).toEqual([]);
  expect(byTestId('precision-lock-on').textContent).toContain('Locking on A1');
  await user.keyboard('{Enter}');
  clock.advance(LOCK_ON_MS);
  expect(actions).toEqual([]);
  await user.keyboard('{Enter}');
  clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['a1']);
});

// regression: battleship-aim-cleared-by-unchanged-position
test('a refreshed game record keeps the lock when its position is unchanged', () => {
  const position = encodeBattleshipPosition([]);
  const [record, setRecord] = createSignal({ position, syncKey: 0 });
  const actions: string[] = [];
  const view = renderBoard(() => (
    <BattleshipBoard
      position={record().position}
      orientation="white"
      interactive
      sound={false}
      syncKey={record().syncKey}
      setup={fleet}
      hand={null}
      committed={[]}
      commitment={null}
      testId="refresh"
      onAction={(cell) => actions.push(cell)}
    />
  ));
  fireEvent.click(byTestId('refresh-target-f10'));
  setRecord({ position, syncKey: 0 });
  flush();
  expect(byTestId('refresh-lock-on').textContent).toContain('Locking on F10');
  view.clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['f10']);
  setRecord({ position, syncKey: 1 });
  flush();
  expect(byTestId('refresh-hint').textContent).toContain('Tap a cell to fire');
});

test('all 100 target cells are directly interactive, with no Fire or Cancel buttons', () => {
  // regression: battleship-large-targets-unavailable
  // regression: battleship-target-confirmation-competes-with-navigation
  const { actions, clock } = mount();
  const cells = byTestId('precision-target-grid').querySelectorAll('button');
  expect(cells.length).toBe(100);
  fireEvent.click(byTestId('precision-target-j10'));
  expect(
    byTestId('precision-confirmation').querySelectorAll('button')
  ).toHaveLength(0);
  expect(
    document.querySelector('[data-testid="precision-large-targets"]') === null
  ).toBe(true);
  clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['j10']);
});

// regression: battleship-enlargement-loses-aim-context
test('locking on J10 keeps all 100 cells and shot outcomes visible', () => {
  const { actions } = mount(
    encodeBattleshipPosition([
      'a1:hit',
      'e5:miss',
      'b1:sunk:destroyer',
      'c3:hit',
    ])
  );
  fireEvent.click(byTestId('precision-target-j10'));
  expect(byTestId('precision-target-j10').getAttribute('data-emphasis')).toBe(
    'preview'
  );
  expect(
    byTestId('precision-target-grid').querySelectorAll('button').length
  ).toBe(100);
  expect(byTestId('precision-lock-on').textContent).toContain('Locking on J10');
  expect(byTestId('precision-target-b1').getAttribute('aria-label')).toBe(
    'B1: hit, sunk Destroyer, latest shot'
  );
  expect(actions).toEqual([]);
});

test('a lock that outlives the turn never fires', () => {
  const [interactive, setInteractive] = createSignal(true);
  const actions: string[] = [];
  const view = renderBoard(() => (
    <BattleshipBoard
      position={encodeBattleshipPosition([])}
      orientation="white"
      interactive={interactive()}
      sound={false}
      syncKey={0}
      setup={fleet}
      hand={null}
      committed={[]}
      commitment={null}
      testId="expired"
      onAction={(cell) => actions.push(cell)}
    />
  ));
  fireEvent.click(byTestId('expired-target-c4'));
  setInteractive(false);
  flush();
  view.clock.advance(LOCK_ON_MS);
  setInteractive(true);
  flush();
  expect(byTestId('expired-hint').textContent).toContain('Tap a cell to fire');
  view.clock.advance(LOCK_ON_MS);
  expect(actions).toEqual([]);
});
