import { expect, test } from 'bun:test';
import {
  BattleshipBoard,
  LOCK_ON_MS,
} from '@libs/battleship-client-ts/battleship-board';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import { fireEvent } from '@solidjs/testing-library';
import { byTestId, renderBoard } from './render';

const fleet =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';

// regression: battleship-desktop-aims-in-two-steps
test('on a wide screen a cell of the whole board is aimed at directly', () => {
  const actions: string[] = [];
  const view = renderBoard(
    () => (
      <BattleshipBoard
        position={encodeBattleshipPosition([])}
        orientation="white"
        interactive
        sound={false}
        syncKey={0}
        setup={fleet}
        hand={null}
        committed={[]}
        commitment={null}
        testId="wide"
        onAction={(cell) => actions.push(cell)}
      />
    ),
    1440
  );
  expect(document.querySelector('[data-testid="wide-area-0"]')).toBeNull();
  expect(document.querySelector('[data-testid="wide-aim-grid"]')).toBeNull();
  expect(byTestId('wide-hint').textContent).toContain('Tap a cell to fire');
  fireEvent.click(byTestId('wide-target-j10'));
  expect(byTestId('wide-target-j10').getAttribute('data-emphasis')).toBe(
    'preview'
  );
  expect(byTestId('wide-lock-on').textContent).toContain('Locking on J10');
  view.clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['j10']);
});

test('on a phone a cell of the whole board is aimed at directly without the region workbench', () => {
  const actions: string[] = [];
  const view = renderBoard(() => (
    <BattleshipBoard
      position={encodeBattleshipPosition([])}
      orientation="white"
      interactive
      sound={false}
      syncKey={0}
      setup={fleet}
      hand={null}
      committed={[]}
      commitment={null}
      testId="phone"
      onAction={(cell) => actions.push(cell)}
    />
  ));
  expect(document.querySelector('[data-testid="phone-region"]') === null).toBe(
    true
  );
  expect(document.querySelector('[data-testid="phone-area-0"]') === null).toBe(
    true
  );
  expect(
    document.querySelector('[data-testid="phone-aim-grid"]') === null
  ).toBe(true);
  expect(byTestId('phone-target-grid').closest('[inert]') === null).toBe(true);
  expect(byTestId('phone-target-roster').textContent).toContain('5/5 afloat');
  expect(byTestId('phone-hint').textContent).toContain('Tap a cell to fire');
  expect(byTestId('phone-hint').textContent).not.toContain('in A1–E2');
  fireEvent.click(byTestId('phone-target-j10'));
  expect(byTestId('phone-target-j10').getAttribute('data-emphasis')).toBe(
    'preview'
  );
  expect(byTestId('phone-lock-on').textContent).toContain('Locking on J10');
  view.clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['j10']);
});
