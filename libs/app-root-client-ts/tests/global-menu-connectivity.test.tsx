import { describe, expect, test } from 'bun:test';
import { connectivityMenuAction } from '@libs/app-root-client-ts/app-header-global-menu-view';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { labelInName } from '@pkgs/a11y-shared-ts/name-rules';
import { FloatingMenu } from '@pkgs/ui-root-client-ts/floating-menu';
import { buildOverflowMenuContent } from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { screen } from '@solidjs/testing-library';
import { renderChrome } from './render-chrome';

const ANCHOR = { x: 300, y: 20, width: 40, height: 40 };
const noop = (): void => undefined;

describe('account menu connectivity row', () => {
  test('says its visible label: "Connectivity Online", not just "Online"', () => {
    const row = connectivityMenuAction({
      label: 'Connectivity',
      status: 'online',
      statusLabel: 'Online',
      onClick: noop,
    });
    renderChrome(() => (
      <FloatingMenu
        open
        onClose={noop}
        anchor={ANCHOR}
        label="Account menu"
        content={buildOverflowMenuContent([row], noop)}
      />
    ));
    expect(auditTree(document.body, [labelInName]).map(formatFailure)).toEqual(
      []
    );
    expect(
      screen.getByRole('menuitem', { name: 'Connectivity Online' })
    ).toBeTruthy();
  });
});
