import { afterEach, expect, test } from 'bun:test';
import type { ConnectionCause } from '@libs/app-root-client-ts/connection-cause';
import { ConnectionScreenView } from '@libs/app-root-client-ts/connection-screen-view';
import { ConnectionValue } from '@libs/app-root-client-ts/connection-value';
import { cleanup, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderChrome } from './render-chrome';

afterEach(cleanup);

test('connection explanations keep their space when the check completes', () => {
  const [cause, setCause] = createSignal<ConnectionCause>('checking');
  renderChrome(() => (
    <ConnectionScreenView
      cause={cause()}
      lastSyncedAtMs={null}
      perfEnabled={false}
      onCheckAgain={() => undefined}
      onNavigate={() => undefined}
    />
  ));
  const checking = screen.getByText(/Checking whether/);
  const connected = screen.getByText(/can be reached. What you do/);
  expect(checking.getAttribute('aria-hidden')).toBe('false');
  expect(connected.getAttribute('aria-hidden')).toBe('true');

  setCause('connected');
  flush();

  expect(checking.getAttribute('aria-hidden')).toBe('true');
  expect(connected.getAttribute('aria-hidden')).toBe('false');
  expect(connected.parentElement).toBe(checking.parentElement);
});

test('a longer status uses the same leading edge in the value column', () => {
  const [value, setValue] = createSignal('Not yet');
  renderChrome(() => <ConnectionValue value={value()} />);
  const label = screen.getByText('Not yet');
  expect(label.classList.contains('text-start')).toBe(true);

  setValue('Dec 6, 2026, 10:24 AM');
  flush();

  expect(screen.getByText('Dec 6, 2026, 10:24 AM')).toBe(label);
});
