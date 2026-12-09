import { expect, mock, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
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
    const stop = mock();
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
          onStop={role === 'host' ? stop : undefined}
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
      role === 'host' ? 'Stop space' : 'Leave space',
    ]);
    fireEvent.click(
      within(bar).getByRole('button', { name: 'Minimize space' })
    );
    expect(minimize).toHaveBeenCalledTimes(1);
    expect(leave).not.toHaveBeenCalled();
    expect(stop).not.toHaveBeenCalled();
    if (role === 'host') {
      const stopButton = within(bar).getByRole('button', {
        name: 'Stop space',
      });
      const path =
        stopButton.querySelector('svg path')?.getAttribute('d') ?? '';
      expect(path).not.toBe('');
      expect(path).not.toBe(
        'M15.5 4c.28 0 .5.22.5.5v11a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11c0-.28.22-.5.5-.5zm-11-1C3.67 3 3 3.67 3 4.5v11c0 .83.67 1.5 1.5 1.5h11c.83 0 1.5-.67 1.5-1.5v-11c0-.83-.67-1.5-1.5-1.5z'
      );
    }
  }
);

test('permission changes update the bar; Minimize stays, before any destructive action', () => {
  const press = mock();
  const [grants, setGrants] = createSignal({
    settings: false,
    leave: false,
    stop: false,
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
      onStop={grants().stop ? press : undefined}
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
        stop: fc.boolean(),
      }),
      (next) => {
        setGrants(next);
        flush();
        expect(
          bar.queryByRole('button', { name: 'Space settings' }) !== null
        ).toBe(next.settings);
        expect(
          bar.queryByRole('button', { name: 'Leave space' }) !== null
        ).toBe(next.leave && !next.stop);
        expect(bar.queryByRole('button', { name: 'Stop space' }) !== null).toBe(
          next.stop
        );
        const labels = bar
          .getAllByRole('button')
          .map((button) => button.getAttribute('aria-label'));
        const minimize = labels.indexOf('Minimize space');
        expect(minimize).toBeGreaterThan(0);
        const destructive = labels.findIndex(
          (label) => label === 'Leave space' || label === 'Stop space'
        );
        if (destructive !== -1) expect(destructive).toBeGreaterThan(minimize);
        expect(labels.length - 1).toBe(
          destructive === -1 ? minimize : destructive
        );
      }
    )
  );
});
