import { expect, test } from 'bun:test';
import { auditNotificationRoutes } from '@pkgs/notification-adapter-shared-ts/notification-route';
import { mountedApi } from './mounted-api.fixture';

const audit = auditNotificationRoutes((await mountedApi()).routes);

test('every provider notification the API mounts goes through the notification port', () => {
  expect(audit.violations).toEqual([]);
});

test('each notification the API receives names its reconcile entry point and an authority it can be read from', () => {
  expect(
    audit.declared.map(({ method, path, declaration }) => ({
      method,
      path,
      kind: declaration.kind,
      source:
        declaration.kind === 'notification' ? declaration.source.kind : null,
    }))
  ).toEqual([
    {
      method: 'POST',
      path: '/api/billing/checkout/return',
      kind: 'notification',
      source: 'authoritative',
    },
    {
      method: 'POST',
      path: '/api/billing/callback/:provider',
      kind: 'notification',
      source: 'authoritative',
    },
  ]);
});
