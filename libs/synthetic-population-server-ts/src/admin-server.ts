import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import { decideGrantsOnServer } from '@libs/permissions-server-ts/decide-on-server';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { requirePermission } from '@libs/permissions-shared-ts/require-permission';
import { defineSubServer, type SubServerCtx } from '@libs/sub-shared-ts/server';
import { SYNTHETIC_POPULATION_TOPIC } from '@libs/synthetic-population-shared-ts/synthetic-population-topic';
import { Hono } from 'hono';
import { notifySyntheticPopulation } from './request-ports';
import { createSyntheticPopulationRoutes } from './synthetic-population-routes';

function routes(ctx: SubServerCtx) {
  const ports = {
    clock: ctx.clock,
    createId: ctx.createId,
    notify: notifySyntheticPopulation,
  };
  const administration = createSyntheticPopulationRoutes({
    getDb: ctx.getSqlClient,
    ports,
    authorize: async (request, permission) => {
      const store = requireRequestStore();
      const auth = appAuth(
        await store.sessionAuth.resolveAuthContext(store.sqlClient, request)
      );
      await requirePermission({
        db: store.sqlClient,
        auth,
        permission,
        nowMs: store.clock.now(),
      });
      return auth?.myId ?? '';
    },
  });
  return new Hono().route('/admin/synthetic-population', administration);
}

export const SYNTHETIC_POPULATION_ADMIN_SERVER = defineSubServer({
  name: 'population-administration',
  // Live notices reach whoever may view the Synthetic Population.
  pubsubTopics: async (ctx) =>
    (
      await decideGrantsOnServer(ctx.db, {
        actor: ctx,
        keys: [PERMISSION.syntheticPopulationView],
        nowMs: ctx.nowMs,
      })
    ).includes(PERMISSION.syntheticPopulationView)
      ? [SYNTHETIC_POPULATION_TOPIC]
      : [],
  routes,
});
