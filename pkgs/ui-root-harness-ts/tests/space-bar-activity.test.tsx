import { expect, mock, test } from 'bun:test';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
import type { SpaceActivityPill } from '@pkgs/space-ui-client-ts/space-types';
import { fireEvent, within } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderUi } from './render';

const HOST = { role: 'host' } as const;

function bar(
  props: { onActivity?: () => void; activity?: SpaceActivityPill | null },
  width = 390
) {
  const { container } = renderUi(
    () => (
      <SpaceShell
        spaceName="Game night"
        {...HOST}
        onBack={mock()}
        onMembers={mock()}
        onMinimize={mock()}
        {...props}
      >
        <p>{'Stage'}</p>
      </SpaceShell>
    ),
    { width }
  );
  return within(within(container).getByRole('banner'));
}

test('a space that offers its activity has a button for it, after People', () => {
  const open = mock();
  const view = bar({ onActivity: open });
  const labels = view
    .getAllByRole('button')
    .map((button) => button.getAttribute('aria-label'));
  expect(labels.indexOf('Space activity')).toBe(
    labels.indexOf('People in this space') + 1
  );
  fireEvent.click(view.getByRole('button', { name: 'Space activity' }));
  expect(open).toHaveBeenCalledTimes(1);
});

test('a space that offers no activity has no button for it', () => {
  const view = bar({});
  expect(view.queryByRole('button', { name: 'Space activity' })).toBeNull();
});

test('the button grows into a pill that says what just happened, and folds back', () => {
  const open = mock();
  const [pill, setPill] = createSignal<SpaceActivityPill | null>(null);
  const { container } = renderUi(
    () => (
      <SpaceShell
        spaceName="Game night"
        {...HOST}
        onBack={mock()}
        onMembers={mock()}
        onMinimize={mock()}
        onActivity={open}
        activity={pill()}
      >
        <p>{'Stage'}</p>
      </SpaceShell>
    ),
    { width: 390 }
  );
  const view = within(within(container).getByRole('banner'));
  const button = view.getByRole('button', { name: 'Space activity' });
  expect(button.getAttribute('data-open')).toBe('false');
  expect(view.getByRole('status').textContent).toBe('');

  setPill({ id: '7:0', text: 'Bob joined', tone: 'arrival' });
  flush();
  expect(button.getAttribute('data-open')).toBe('true');
  expect(button.getAttribute('data-tone')).toBe('arrival');
  expect(button.textContent).toContain('Bob joined');
  expect(view.getByRole('status').textContent).toBe('Bob joined');

  fireEvent.click(button);
  expect(open).toHaveBeenCalledTimes(1);

  setPill(null);
  flush();
  expect(button.getAttribute('data-open')).toBe('false');
  expect(view.getByRole('status').textContent).toBe('');
});
