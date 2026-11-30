import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { OBSERVATORY_TOPIC } from '@libs/observatory-shared-ts/live-session';
import { decideGrantsOnServer } from '@libs/permissions-server-ts/decide-on-server';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { requirePermission } from '@libs/permissions-shared-ts/require-permission';
import { defineSubServer, type SubServer } from '@libs/sub-shared-ts/server';
import { Hono } from 'hono';
import { createObservatoryRoutes } from './observatory-routes';
import type { SyntheticPopulationPortFactory } from './ports';

import { authContext, observatoryPorts } from './request-ports';

/**
 * The User Observatory's server: every app's live-session reports, and the
 * authorized reads of who is online now and watching them live. The
 * Synthetic Population says which accounts are Synthetic Users.
 */
export function createObservatoryAdminServer(
  population: SyntheticPopulationPortFactory
): SubServer {
  return defineSubServer({
    name: 'observatory',
    // Live notices reach whoever may view the Observatory.
    pubsubTopics: async (ctx) =>
      (
        await decideGrantsOnServer(ctx.db, {
          actor: ctx,
          keys: [PERMISSION.observatoryView],
          nowMs: ctx.nowMs,
        })
      ).includes(PERMISSION.observatoryView)
        ? [OBSERVATORY_TOPIC]
        : [],
    routes: (ctx) => {
      const ports = observatoryPorts(ctx, population);
      return new Hono().route(
        '/admin/observatory',
        createObservatoryRoutes({
          getDb: ctx.getSqlClient,
          ports,
          authorize: async (request, permission) => {
            const store = requireRequestStore();
            const auth = await authContext(request);
            await requirePermission({
              db: store.sqlClient,
              auth,
              permission,
              nowMs: store.clock.now(),
            });
            return auth?.myId ?? '';
          },
        })
      );
    },
  });
}
