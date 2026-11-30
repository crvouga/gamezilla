import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import { requireAdminAccess } from '@libs/permissions-shared-ts/require-permission';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import { Hono } from 'hono';

export const ADMINISTRATION_GATE_SERVER = defineSubServer({
  name: 'administration',
  routes: () =>
    new Hono().use('/admin/*', async (c, next) => {
      const store = requireRequestStore();
      const context = await store.sessionAuth.resolveAuthContext(
        store.sqlClient,
        c.req.raw
      );
      await requireAdminAccess({
        db: store.sqlClient,
        auth: appAuth(context),
        nowMs: store.clock.now(),
      });
      await next();
    }),
});
