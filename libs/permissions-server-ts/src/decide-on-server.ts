import type { AccessScope } from '@libs/permissions-shared-ts/access-scope';
import { decideGrantsForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import type { AppGrantKey } from '@libs/permissions-shared-ts/permission-catalog';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export function decideGrantsOnServer(
  db: Pick<SqlClient, 'query'>,
  args: {
    readonly actor: {
      readonly deviceId: string;
      readonly accountId: string | null;
    };
    readonly keys: readonly AppGrantKey[];
    readonly nowMs: number;
    readonly scope?: AccessScope;
  }
): Promise<readonly AppGrantKey[]> {
  return decideGrantsForActor(db, {
    identity: {
      actorId: args.actor.deviceId,
      accountId: args.actor.accountId,
      isAnon: args.actor.accountId === null,
    },
    keys: args.keys,
    nowMs: args.nowMs,
    clientAtMs: args.nowMs,
    scope: args.scope,
  });
}
