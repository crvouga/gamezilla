import { expect, test } from 'bun:test';
import { createAuthApp } from '@pkgs/auth-inhouse-server-ts/create-auth-app';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { auditNotificationRoutes } from '@pkgs/notification-adapter-shared-ts/notification-route';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';

function mountedAuthRoutes() {
  const { clock } = createHarnessClock();
  const { createId } = createHarnessIds(7);
  return createAuthApp({
    getSql: (): SqlClient => {
      throw new Error('no database in this test');
    },
    clock,
    createId,
    secret: 'notification-routes-secret-0123456789',
    baseURL: 'https://api.example.test',
    trustedOrigins: [],
    providers: {},
    http: {
      fetch: () => Promise.reject(new Error('no network in this test')),
    },
  }).routes;
}

test('every provider notification the IdP receives goes through the notification port with a declared source', () => {
  const audit = auditNotificationRoutes(mountedAuthRoutes());
  expect(audit.violations).toEqual([]);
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
      method: 'GET',
      path: '/auth/callback/:provider',
      kind: 'interactive-return',
      source: null,
    },
    {
      method: 'POST',
      path: '/auth/callback/:provider',
      kind: 'interactive-return',
      source: null,
    },
    {
      method: 'POST',
      path: '/auth/apple/notifications',
      kind: 'notification',
      source: 'push-only',
    },
  ]);
});
