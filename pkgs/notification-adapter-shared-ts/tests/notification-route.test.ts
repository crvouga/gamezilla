import { describe, expect, test } from 'bun:test';
import { readableSource } from '@pkgs/notification-adapter-shared-ts/authoritative-source';
import { isNotificationShapedPath } from '@pkgs/notification-adapter-shared-ts/notification-paths';
import type {
  NotificationObservation,
  NotificationRoute,
} from '@pkgs/notification-adapter-shared-ts/notification-route';
import {
  auditNotificationRoutes,
  defineInteractiveReturn,
  defineNotificationRoute,
} from '@pkgs/notification-adapter-shared-ts/notification-route';
import { Hono } from 'hono';

type Hint = { readonly orderId: string };

const SOURCE = readableSource({
  authority: 'orders',
  readAuthoritative: (orderId: string) =>
    Promise.resolve(orderId === 'o1' ? { paid: true } : null),
});

function route(
  overrides: Partial<NotificationRoute<Hint, string>> = {}
): NotificationRoute<Hint, string> {
  return {
    name: 'orders',
    source: SOURCE,
    read: async ({ rawBody, params }) =>
      rawBody === 'forged'
        ? { kind: 'reply', reply: { status: 400, body: { error: 'forged' } } }
        : { kind: 'hint', hint: { orderId: `${params['shop']}:${rawBody}` } },
    reconcile: (hint) => Promise.resolve(`reconciled ${hint.orderId}`),
    reply: (outcome) => ({ status: 200, body: { outcome } }),
    ...overrides,
  };
}

function post(app: Hono, body: string) {
  return app.request('/shops/s1/webhook', { method: 'POST', body });
}

describe('defineNotificationRoute', () => {
  test('a verified hint is handed to the reconcile entry point and its outcome replied', async () => {
    const observed: NotificationObservation[] = [];
    const app = new Hono().post(
      '/shops/:shop/webhook',
      defineNotificationRoute(
        route({ observe: (observation) => observed.push(observation) })
      )
    );
    const response = await post(app, 'o1');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ outcome: 'reconciled s1:o1' });
    expect(observed).toEqual([{ kind: 'replied', status: 200 }]);
  });

  test('a refused reading replies without reconciling', async () => {
    const reconciled: Hint[] = [];
    const app = new Hono().post(
      '/shops/:shop/webhook',
      defineNotificationRoute(
        route({
          reconcile: (hint) => {
            reconciled.push(hint);
            return Promise.resolve('never');
          },
        })
      )
    );
    const response = await post(app, 'forged');
    expect(response.status).toBe(400);
    expect(reconciled).toEqual([]);
  });

  test('a failed reconcile is observed and left to the error handler', async () => {
    const observed: NotificationObservation[] = [];
    const app = new Hono()
      .post(
        '/shops/:shop/webhook',
        defineNotificationRoute(
          route({
            reconcile: () => Promise.reject(new Error('store unavailable')),
            observe: (observation) => observed.push(observation),
          })
        )
      )
      .onError((_error, c) => c.json({ error: 'failed' }, 500));
    expect((await post(app, 'o1')).status).toBe(500);
    expect(observed).toEqual([{ kind: 'failed' }]);
  });
});

describe('auditNotificationRoutes', () => {
  test('a provider-shaped route registered without the port is refused', () => {
    const app = new Hono()
      .post('/billing/webhook', (c) => c.json({ ok: true }))
      .get('/profile', (c) => c.json({ ok: true }));
    const audit = auditNotificationRoutes(app.routes);
    expect(audit.declared).toEqual([]);
    expect(audit.violations).toHaveLength(1);
    expect(audit.violations[0]).toStartWith('POST /billing/webhook ');
  });

  test('routes registered through the port are declared with their source, even inside a sub-app with its own error handler', () => {
    const inner = new Hono()
      .post('/orders/callback', defineNotificationRoute(route()))
      .get(
        '/oauth/return',
        defineInteractiveReturn('the person sees the result', async (c) =>
          c.json({ ok: true })
        )
      );
    inner.onError((_error, c) => c.json({ error: 'failed' }, 500));
    const audit = auditNotificationRoutes(
      new Hono().route('/api', inner).routes
    );
    expect(audit.violations).toEqual([]);
    expect(
      audit.declared.map((declared) => [
        declared.method,
        declared.path,
        declared.declaration.kind,
      ])
    ).toEqual([
      ['POST', '/api/orders/callback', 'notification'],
      ['GET', '/api/oauth/return', 'interactive-return'],
    ]);
  });
});

describe('audit declaration rules', () => {
  test('middleware ahead of a declared handler on the same route does not hide the declaration', () => {
    const app = new Hono().post(
      '/orders/callback',
      async (_c, next) => {
        await next();
      },
      defineNotificationRoute(route())
    );
    const audit = auditNotificationRoutes(app.routes);
    expect(audit.violations).toEqual([]);
    expect(audit.declared).toHaveLength(1);
  });

  test('a push-only source must name its gap and an interactive return its reason', () => {
    const app = new Hono()
      .post(
        '/apple/notifications',
        defineNotificationRoute(
          route({
            source: { kind: 'push-only', authority: 'apple', gap: ' ' },
          })
        )
      )
      .get(
        '/oauth/return',
        defineInteractiveReturn('', async (c) => c.json({ ok: true }))
      );
    expect(auditNotificationRoutes(app.routes).violations).toEqual([
      'POST /apple/notifications declares a push-only source without naming the gap it leaves',
      'GET /oauth/return is an interactive return without a reason',
    ]);
  });
});

describe('isNotificationShapedPath', () => {
  test('provider-shaped paths are recognised by segment, not by substring', () => {
    expect(isNotificationShapedPath('/api/billing/callback/:provider')).toBe(
      true
    );
    expect(isNotificationShapedPath('/api/billing/checkout/return')).toBe(true);
    expect(isNotificationShapedPath('/api/stripe/webhooks')).toBe(true);
    expect(isNotificationShapedPath('/api/returns-policy')).toBe(false);
    expect(isNotificationShapedPath('/api/notifications/read-all')).toBe(false);
  });
});
