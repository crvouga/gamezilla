/** @jsxImportSource @solidjs/web */
/** The account menu in the app bar: the face alone, named as the menu. */

import { afterEach, expect, test } from 'bun:test';
import { AppHeaderGlobalMenuView } from '@libs/app-root-client-ts/app-header-global-menu-view';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { labelInName } from '@pkgs/a11y-shared-ts/name-rules';
import { cleanup, screen } from '@solidjs/testing-library';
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
      onNavigate={() => undefined}
    />
  ));
  expect(screen.queryByText('@avery')).toBeNull();
  expect(screen.getByRole('button', { name: 'Account menu' })).toBeTruthy();
  expect(auditTree(document.body, [labelInName]).map(formatFailure)).toEqual(
    []
  );
});
