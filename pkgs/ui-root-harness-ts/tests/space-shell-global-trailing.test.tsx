import { expect, test } from 'bun:test';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
import type { SpaceRole } from '@pkgs/space-ui-client-ts/space-types';
import { AppFrameChromeProvider } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { renderUi } from './render';

const GUEST: SpaceRole = 'guest';

function shell(): JSX.Element {
  return (
    <SpaceShell
      spaceName="bob's space"
      role={GUEST}
      onBack={() => {}}
      onMembers={() => {}}
      onMinimize={() => {}}
    >
      <div />
    </SpaceShell>
  );
}

function renderInApp(ui: () => JSX.Element) {
  return renderUi(() => (
    <SurfaceStackProvider>
      <AppFrameChromeProvider
        globalStatus={<div data-testid="status" />}
        globalTrailing={<div data-testid="account" />}
        notifications={<div data-testid="bell" />}
      >
        {ui()}
      </AppFrameChromeProvider>
    </SurfaceStackProvider>
  ));
}

test('the space’s top bar leaves the app’s account menu out', () => {
  renderInApp(shell);
  expect(document.querySelector('[data-space-row="actions"]')).not.toBeNull();
  expect(screen.queryByTestId('account')).toBeNull();
});

// regression: space-bar-hides-connection-status
test('the space’s top bar still shows the app’s status', () => {
  renderInApp(shell);
  const row = document.querySelector('[data-space-row="actions"]');
  expect(row?.contains(screen.getByTestId('status'))).toBe(true);
});

test('the space’s bar keeps the notifications bell in sight mid-game', () => {
  renderInApp(shell);
  const row = document.querySelector('[data-space-row="actions"]');
  expect(row?.contains(screen.getByTestId('bell'))).toBe(true);
});

test('the space’s bar wears its accent, unlike the app bar', () => {
  renderInApp(shell);
  const bar = document.querySelector('[data-component="SpaceBar"]');
  expect(bar).not.toBeNull();
  expect(bar?.getAttribute('data-shape')).toBe('bar');
  expect(bar?.getAttribute('data-accent')).toBe('primary');
});
