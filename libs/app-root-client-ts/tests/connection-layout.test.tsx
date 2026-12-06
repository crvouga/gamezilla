import { afterEach, expect, test } from 'bun:test';
import type { ConnectionCause } from '@libs/app-root-client-ts/connection-cause';
import { ConnectionScreenView } from '@libs/app-root-client-ts/connection-screen-view';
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
