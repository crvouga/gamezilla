import type {
  NotificationReading,
  NotificationReceipt,
} from '@pkgs/notification-adapter-shared-ts/notification-route';
import { defineNotificationRoute } from '@pkgs/notification-adapter-shared-ts/notification-route';
import type { AppleNotification } from './apple-notifications';
import { verifyAppleNotification } from './apple-notifications';
import type { AppleProvider } from './apple-oauth';
import type { ReconcileAppleNotification } from './reconcile-apple-notification';

function signedPayload(rawBody: string): unknown {
  try {
    const raw: unknown = JSON.parse(rawBody);
    return raw !== null && typeof raw === 'object'
      ? (raw as Record<string, unknown>)['payload']
      : undefined;
  } catch {
    return undefined;
  }
}

async function readAppleNotification(
  apple: AppleProvider | null,
  receipt: NotificationReceipt
): Promise<NotificationReading<AppleNotification>> {
  if (apple === null) {
    return {
      kind: 'reply',
      reply: { status: 404, body: { error: 'provider_disabled' } },
    };
  }
  const payload = signedPayload(receipt.rawBody);
  if (typeof payload !== 'string') {
    return {
      kind: 'reply',
      reply: { status: 400, body: { error: 'invalid_payload' } },
    };
  }
  try {
    return {
      kind: 'hint',
      hint: await verifyAppleNotification(apple, payload),
    };
  } catch {
    return {
      kind: 'reply',
      reply: { status: 401, body: { error: 'invalid_signature' } },
    };
  }
}

export function appleNotificationRoute(
  apple: AppleProvider | null,
  reconcile: ReconcileAppleNotification
) {
  return defineNotificationRoute({
    name: 'Sign in with Apple server-to-server notification',
    source: {
      kind: 'push-only',
      authority: 'Sign in with Apple',
      gap: 'Apple offers no read of consent, account deletion or relay forwarding, so a lost notification leaves sessions and the relay flag as they were until the person signs in again or the session expires',
    },
    read: (receipt) => readAppleNotification(apple, receipt),
    reconcile,
    reply: (result) => ({ status: 200, body: { ok: true, result } }),
  });
}
