/** @jsxImportSource @solidjs/web */

import { expect, mock, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { SpaceShell } from '@pkgs/ui-root-client-ts/space-shell';
import { fireEvent, within } from '@solidjs/testing-library';
import fc from 'fast-check';
import { createSignal, flush } from 'solid-js';
import { renderUi } from './render';

// regression: space-bar-actions-hidden
test.each([
  { game: 'Quoridor', width: 320, role: 'host' },
  { game: 'Pong', width: 390, role: 'guest' },
  { game: 'Quoridor', width: 1440, role: 'host' },
] as const)(
  '$game at $width exposes every $role action, the destructive one last',
  ({ game, width, role }) => {
    const minimize = mock();
    const leave = mock();
    const end = mock();
    const { container } = renderUi(
      () => (
        <SpaceShell
          spaceName="Friday game night with the whole family"
          title={game}
          role={role}
          onBack={mock()}
          onMembers={mock()}
          onSettings={role === 'host' ? mock() : undefined}
          onLeave={leave}
          onEnd={role === 'host' ? end : undefined}
          onMinimize={minimize}
        >
          <p>{game}</p>
        </SpaceShell>
      ),
      { width }
    );
    const bar = within(container).getByRole('banner');
    const buttons = within(bar).getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Back to spaces',
      'People in this space',
      ...(role === 'host' ? ['Space settings'] : []),
      'Minimize space',
      role === 'host' ? 'End space' : 'Leave space',
    ]);
    fireEvent.click(
      within(bar).getByRole('button', { name: 'Minimize space' })
    );
    expect(minimize).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
  }
);

test('permission changes update the bar; Minimize stays, before any destructive action', () => {
  const press = mock();
  const [grants, setGrants] = createSignal({
    settings: false,
    leave: false,
    end: false,
  });
  const role = 'guest' as const;
  const { container } = renderUi(() => (
    <SpaceShell
      spaceName="Game night"
      role={role}
      onBack={press}
      onMembers={press}
      onMinimize={press}
      onSettings={grants().settings ? press : undefined}
      onLeave={grants().leave ? press : undefined}
      onEnd={grants().end ? press : undefined}
    >
      <p>{'Stage'}</p>
    </SpaceShell>
  ));
  const bar = within(within(container).getByRole('banner'));
  assertProperty(
    'space bar permissions',
    fc.property(
      fc.record({
        settings: fc.boolean(),
        leave: fc.boolean(),
        end: fc.boolean(),
      }),
      (next) => {
        setGrants(next);
        flush();
        expect(
          bar.queryByRole('button', { name: 'Space settings' }) !== null
        ).toBe(next.settings);
        expect(
          bar.queryByRole('button', { name: 'Leave space' }) !== null
        ).toBe(next.leave && !next.end);
        expect(bar.queryByRole('button', { name: 'End space' }) !== null).toBe(
          next.end
        );
        const labels = bar
          .getAllByRole('button')
          .map((button) => button.getAttribute('aria-label'));
        const minimize = labels.indexOf('Minimize space');
        expect(minimize).toBeGreaterThan(0);
        const destructive = labels.findIndex(
          (label) => label === 'Leave space' || label === 'End space'
        );
        if (destructive !== -1) expect(destructive).toBeGreaterThan(minimize);
        expect(labels.length - 1).toBe(
          destructive === -1 ? minimize : destructive
        );
      }
    )
  );
});
