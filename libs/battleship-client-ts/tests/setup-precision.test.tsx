import { expect, test } from 'bun:test';
import { BattleshipSetupBoard } from '@libs/battleship-client-ts/battleship-setup-board';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { fireEvent, screen } from '@solidjs/testing-library';
import { byTestId, renderBoard } from './render';

test('a phone opens on the whole board, as on a wide screen', () => {
  // regression: battleship-phone-placement-default
  const original = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
  try {
    renderBoard(() => (
      <SurfaceStackProvider>
        <BattleshipSetupBoard
          setup=""
          side="white"
          locked={false}
          testId="setup"
          onChange={() => undefined}
        />
      </SurfaceStackProvider>
    ));
    expect(byTestId('setup-grid').closest('[inert]')).toBeNull();
    expect(screen.queryByTestId('setup-cell-j10')).not.toBeNull();
  } finally {
    if (original) Object.defineProperty(window, 'matchMedia', original);
    else Reflect.deleteProperty(window, 'matchMedia');
  }
});

// regression: battleship-locked-fleet-blocks-inspection
test('a locked fleet keeps every square available for inspection', () => {
  renderBoard(() => (
    <BattleshipSetupBoard
      setup="fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@i10h"
      side="white"
      locked={true}
      testId="setup"
      onChange={() => undefined}
    />
  ));
  const grid = byTestId('setup-grid');
  expect(grid.querySelectorAll('[data-cell]')).toHaveLength(100);
  const corner = byTestId('setup-cell-j10');
  expect(corner.closest('[inert], [aria-hidden="true"]')).toBeNull();
  expect(corner).toHaveAccessibleName('J10: Destroyer');
  expect(corner).toHaveAttribute('aria-disabled', 'true');
});

// regression: battleship-round8-spatial-placement
// regression: battleship-placement-recovery-travel
test('a refused Battleship stays selected for direct recovery at F6', () => {
  const changes: string[] = [];
  renderBoard(() => (
    <BattleshipSetupBoard
      setup="fleet:carrier@b1h"
      side="white"
      locked={false}
      testId="setup"
      onChange={(next) => changes.push(next)}
    />
  ));
  const grid = byTestId('setup-grid');
  fireEvent.click(byTestId('setup-cell-a1'));
  expect(changes).toEqual([]);
  expect(byTestId('setup-refusal')).toHaveTextContent('overlap');
  expect(byTestId('setup-ship-battleship')).toHaveAccessibleName(/Battleship/);
  expect(byTestId('setup-grid')).toBe(grid);
  fireEvent.click(byTestId('setup-cell-f6'));
  expect(changes).toEqual(['fleet:carrier@b1h;battleship@f6h']);
});
