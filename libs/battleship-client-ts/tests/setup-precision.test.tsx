import { expect, test } from 'bun:test';
import { BattleshipSetupBoard } from '@libs/battleship-client-ts/battleship-setup-board';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { screen } from '@solidjs/testing-library';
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
