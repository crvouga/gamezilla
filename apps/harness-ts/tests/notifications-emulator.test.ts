import { expect, test } from 'bun:test';
import { openNotificationsEmulator } from '../src/notifications-emulator';

test('the notification screens draw themselves into their element, once it is opened', async () => {
  await import('@crvouga/mockingbird-notifications');
  await import('@crvouga/mockingbird-notifications/ui');
  const opened = openNotificationsEmulator(() => []);
  document.body.append(opened.element);
  try {
    expect(opened.element.childElementCount).toBe(0);
    for (
      let turn = 0;
      turn < 1000 && opened.element.childElementCount === 0;
      turn += 1
    )
      await Promise.resolve();
    const text = opened.element.textContent ?? '';
    expect(text).toContain('Notifications');
    expect(text).not.toContain('could not be loaded');
    expect(text).toContain('No messaging emulators found yet');
  } finally {
    opened.dispose();
    opened.element.remove();
  }
});
