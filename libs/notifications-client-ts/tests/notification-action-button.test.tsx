import { afterEach, expect, mock, test } from 'bun:test';
import { InboxChoiceRefused } from '@libs/notifications-client-ts/inbox-choice-failure';
import { NotificationActionButton } from '@libs/notifications-client-ts/notification-action-button';
import type { Notification } from '@libs/notifications-shared-ts/notification';
import type {
  NotificationAction,
  NotificationCardActions,
} from '@libs/notifications-shared-ts/notification-action';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';

afterEach(cleanup);

const NOW_MS = Date.parse('2023-11-14T22:00:00.000Z');
const BUTTON = 'invite-accept';

const STILL = {
  clock: { now: () => NOW_MS },
  timers: {
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    setInterval: () => 0,
    clearInterval: () => undefined,
  },
};

const ACTION: NotificationAction = {
  id: 'accept',
  label: 'Join',
  variant: 'ghost',
};

const INVITE: Notification = {
  id: 'invite-1',
  sourceNamespace: 'spaces',
  sourceType: 'space_invite',
  sourceId: 'invite-1',
  category: 'action_required',
  title: '@sam invited you to Quick connect four',
  createdAt: '2023-11-14T21:00:00.000Z',
  priority: 0,
  actions: [ACTION],
  payload: {},
  isUnread: true,
  isArchived: false,
  isDismissed: false,
  isActive: true,
};

function mountButton(performAction: NotificationCardActions['performAction']) {
  const actions: NotificationCardActions = {
    performAction,
    markRead: () => Promise.resolve(),
    archive: () => Promise.resolve(),
  };
  renderWithI18n(() => (
    <ClockProvider clock={STILL.clock} timers={STILL.timers}>
      <ThemeProvider>
        <SurfaceStackProvider>
          <ToastProvider>
            <NotificationActionButton
              interaction={INVITE}
              action={ACTION}
              actions={actions}
              emphasis="primary"
              testID={BUTTON}
            />
          </ToastProvider>
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

test('an answer that worked says nothing: the card updates in place', async () => {
  const performAction = mock(() => Promise.resolve());
  mountButton(performAction);
  fireEvent.click(screen.getByTestId(BUTTON));
  await waitFor(() => expect(performAction).toHaveBeenCalledTimes(1));
  expect(screen.queryByTestId('toast')).toBeNull();
  expect(screen.getByTestId(BUTTON).textContent).toContain('Join');
});

test('a refused answer is told in a toast and the pill keeps its own words', async () => {
  mountButton(() =>
    Promise.reject(new InboxChoiceRefused('GONE', 'Already handled'))
  );
  fireEvent.click(screen.getByTestId(BUTTON));
  const toast = await screen.findByTestId('toast');
  expect(toast.getAttribute('data-tone')).toBe('error');
  expect(toast.textContent).toContain(
    "That change wasn't made. The item may no longer be in your inbox."
  );
  expect(screen.getByTestId(BUTTON).textContent).toContain('Join');
});

test('a failed answer can be tried again from its toast', async () => {
  let attempts = 0;
  mountButton(() => {
    attempts += 1;
    return Promise.reject(new Error('boom'));
  });
  fireEvent.click(screen.getByTestId(BUTTON));
  expect((await screen.findByTestId('toast')).textContent).toContain(
    "That change wasn't made. Try again in a moment."
  );
  fireEvent.click(screen.getByTestId('toast-retry'));
  await waitFor(() => expect(attempts).toBe(2));
});
