/** @jsxImportSource @solidjs/web */
/** The account menu in the app bar: the face alone, named as the menu. */

import { afterEach, expect, mock, test } from 'bun:test';
import { AppHeaderGlobalMenuView } from '@libs/app-root-client-ts/app-header-global-menu-view';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { labelInName } from '@pkgs/a11y-shared-ts/name-rules';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import { renderChrome } from './render-chrome';

afterEach(cleanup);

test('in the app bar the trigger is the face alone, named as the account menu', () => {
  renderChrome(() => (
    <AppHeaderGlobalMenuView
      identity={{
        usernameLabel: '@avery',
        email: 'avery@example.test',
        avatar: null,
      }}
      connectivity="online"
      muted={false}
      onMutedChange={() => undefined}
      onNavigate={() => undefined}
    />
  ));
  expect(screen.queryByText('@avery')).toBeNull();
  expect(screen.getByRole('button', { name: 'Account menu' })).toBeTruthy();
  expect(auditTree(document.body, [labelInName]).map(formatFailure)).toEqual(
    []
  );
});

test('the account menu mutes and unmutes sound effects in place', () => {
  const navigate = mock();
  renderChrome(() => {
    const [muted, setMuted] = createSignal(false);
    return (
      <AppHeaderGlobalMenuView
        identity={{ usernameLabel: '@avery', email: null, avatar: null }}
        connectivity="online"
        muted={muted()}
        onMutedChange={setMuted}
        onNavigate={navigate}
      />
    );
  });
  const trigger = screen.getByRole('button', { name: 'Account menu' });
  for (const action of ['Mute sound effects', 'Unmute sound effects']) {
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('menuitem', { name: action }));
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  }
  fireEvent.click(trigger);
  expect(
    screen.getByRole('menuitem', { name: 'Mute sound effects' })
  ).toBeTruthy();
  expect(navigate).not.toHaveBeenCalled();
});
