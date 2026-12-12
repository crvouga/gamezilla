import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import type { QueryCtx } from '@pkgs/sync-engine-shared-ts/queries-types';

import type { AccessScope } from './access-scope';
import { decideForActor } from './decide-for-actor';
import type { AppGrantKey } from './permission-catalog';
import type { AccessReader } from './read-access';

function readerOf(ctx: QueryCtx): AccessReader {
  return ctx.db;
}

export function decideInQuery(
  ctx: QueryCtx,
  key: AppGrantKey,
  scope?: AccessScope
): Promise<Decision> {
  const nowMs = ctx.env.now().getTime();
  return decideForActor(readerOf(ctx), {
    identity: ctx.env,
    key,
    nowMs,
    clientAtMs: nowMs,
    scope,
  });
}

export function queryRequires(
  key: AppGrantKey
): (ctx: QueryCtx) => Promise<boolean> {
  return async (ctx) => (await decideInQuery(ctx, key)).allowed;
}
