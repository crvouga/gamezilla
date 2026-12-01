import type { StripeWebhookEvent } from '@crvouga/mockingbird-service-stripe';
import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type {
  NotificationGate,
  NotificationRoute,
} from '@pkgs/harness-root-shared-ts/notification-policy';
import Stripe from 'stripe';
import { HARNESS_NOTIFICATION_CHANNELS } from './notification-channels';

const MISCONFIGURED_SECRET = 'whsec_misconfigured';

const DELIVERY_BACKOFF_MS = [
  1000, 5000, 30_000, 120_000, 600_000, 3_600_000,
] as const;

export type StripeWebhookEndpoint = {
  readonly account: string;
  readonly url: string;
  readonly secret: string;
  readonly events: readonly string[];
};

type Delivery = {
  readonly event: StripeWebhookEvent;
  readonly endpoint: StripeWebhookEndpoint;
  attempts: number;
  dueAtMs: number;
};

export type StripeWebhookRelay = {
  publish(event: StripeWebhookEvent): void;
  resend(eventId: string): void;
  settled(): Promise<void>;
  dispose(): void;
};

function routed(
  endpoint: StripeWebhookEndpoint,
  route: NotificationRoute
): StripeWebhookEndpoint {
  if (route === 'wrong-endpoint') {
    return { ...endpoint, url: `${endpoint.url}-misconfigured` };
  }
  if (route === 'wrong-secret') {
    return { ...endpoint, secret: MISCONFIGURED_SECRET };
  }
  return endpoint;
}

function subscribed(
  endpoint: StripeWebhookEndpoint,
  event: StripeWebhookEvent
): boolean {
  return (
    endpoint.account === event.account &&
    (endpoint.events.includes('*') || endpoint.events.includes(event.type))
  );
}

async function deliverOnce(
  delivery: Delivery,
  deps: { readonly send: ServerHttp; readonly clock: Clock }
): Promise<boolean> {
  const header = await Stripe.webhooks.generateTestHeaderStringAsync({
    payload: delivery.event.body,
    secret: delivery.endpoint.secret,
    timestamp: Math.floor(deps.clock.now() / 1000),
  });
  try {
    const response = await deps.send(delivery.endpoint.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'stripe-signature': header,
      },
      body: delivery.event.body,
    });
    await response.body?.cancel();
    return response.ok;
  } catch {
    return false;
  }
}

export function createStripeWebhookRelay(deps: {
  readonly endpoints: () => readonly StripeWebhookEndpoint[];
  readonly send: ServerHttp;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly notifications: NotificationGate;
}): StripeWebhookRelay {
  const sent = new Map<string, StripeWebhookEvent>();
  const queue: Delivery[] = [];
  let wake: unknown = null;
  let draining = false;
  let delivering: Promise<void> = Promise.resolve();

  const attempt = (delivery: Delivery) =>
    deliverOnce(delivery, { send: deps.send, clock: deps.clock });

  const schedule = (): void => {
    if (wake !== null) deps.timers.clearTimeout(wake);
    wake = null;
    const next = queue[0];
    if (next === undefined) return;
    wake = deps.timers.setTimeout(
      () => {
        wake = null;
        if (!draining) delivering = drain();
      },
      Math.max(0, next.dueAtMs - deps.clock.now())
    );
  };

  const drain = async (): Promise<void> => {
    if (draining) return;
    draining = true;
    try {
      for (;;) {
        const head = queue[0];
        if (head === undefined || head.dueAtMs > deps.clock.now()) break;
        if (await attempt(head)) {
          queue.shift();
          continue;
        }
        head.attempts += 1;
        const backoff = DELIVERY_BACKOFF_MS[head.attempts - 1];
        if (backoff === undefined) {
          queue.shift();
          continue;
        }
        head.dueAtMs = deps.clock.now() + backoff;
        break;
      }
    } finally {
      draining = false;
      schedule();
    }
  };

  const enqueue = (event: StripeWebhookEvent, route: NotificationRoute) => {
    for (const endpoint of deps.endpoints()) {
      if (!subscribed(endpoint, event)) continue;
      queue.push({
        event,
        endpoint: routed(endpoint, route),
        attempts: 0,
        dueAtMs: deps.clock.now(),
      });
    }
    if (!draining) schedule();
  };

  const notify = (event: StripeWebhookEvent): void => {
    void deps.notifications.notify(
      HARNESS_NOTIFICATION_CHANNELS.billingWebhook,
      (route) => enqueue(event, route)
    );
  };

  return {
    publish(event) {
      sent.set(event.id, event);
      notify(event);
    },
    settled: () => delivering,
    resend(eventId) {
      const event = sent.get(eventId);
      if (event === undefined) {
        throw new Error(`billing: no webhook event ${eventId} was sent`);
      }
      notify(event);
    },
    dispose() {
      if (wake !== null) deps.timers.clearTimeout(wake);
      wake = null;
      queue.length = 0;
    },
  };
}
