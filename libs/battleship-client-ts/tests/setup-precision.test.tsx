import { expect, test } from 'bun:test';
import { BattleshipSetupBoard } from '@libs/battleship-client-ts/battleship-setup-board';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { screen } from '@solidjs/testing-library';
import userEvent from '@testing-library/user-event';
import { createSignal } from 'solid-js';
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

function mountFleet(initial: string, locked = false) {
  const [fleet, setFleet] = createSignal(initial);
  renderBoard(() => (
    <SurfaceStackProvider>
      <BattleshipSetupBoard
        setup={fleet()}
        side="white"
        locked={locked}
        testId="setup"
        onChange={setFleet}
      />
    </SurfaceStackProvider>
  ));
  return fleet;
}

// regression: battleship-placement-recovery-travel
test('an overlap is refused beside the board and rotate recovers in place', async () => {
  const fleet = mountFleet('fleet:carrier@a3h');
  const user = userEvent.setup();
  await user.click(byTestId('setup-ship-battleship'));
  await user.click(byTestId('setup-cell-a1'));
  expect(fleet()).toBe('fleet:carrier@a3h');
  const refusal = byTestId('setup-refusal');
  expect(refusal.getAttribute('role')).toBe('alert');
  expect(refusal.textContent).toContain('overlap the Carrier');
  expect(byTestId('setup-grid').closest('[inert]')).toBeNull();
  await user.click(byTestId('setup-ship-battleship'));
  await user.click(byTestId('setup-cell-a1'));
  expect(fleet()).toBe('fleet:carrier@a3h;battleship@a1h');
  expect(screen.queryByTestId('setup-refusal')).toBeNull();
});

// regression: battleship-round8-spatial-placement
test('the next ship goes to F6 with one press on the board', async () => {
  const fleet = mountFleet('fleet:carrier@a1h');
  const user = userEvent.setup();
  await user.click(byTestId('setup-cell-f6'));
  expect(fleet()).toBe('fleet:carrier@a1h;battleship@f6h');
});

// regression: battleship-locked-fleet-blocks-inspection
test('a locked fleet stays open to inspection while refusing edits', async () => {
  const placed =
    'fleet:carrier@a1h;battleship@a3v;cruiser@c3v;submarine@e3v;destroyer@i7v';
  const fleet = mountFleet(placed, true);
  expect(byTestId('setup-grid').closest('[inert]')).toBeNull();
  expect(byTestId('setup-cell-i8').getAttribute('aria-label')).toBe(
    'I8: Destroyer'
  );
  const user = userEvent.setup();
  await user.click(byTestId('setup-cell-i8'));
  await user.keyboard('r{Enter}');
  expect(fleet()).toBe(placed);
});
