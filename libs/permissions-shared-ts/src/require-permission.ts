import type { AppAuth } from '@libs/auth-shared-ts/auth-context';
import { UnauthorizedError } from '@libs/auth-shared-ts/unauthorized-error';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { decideForActor } from './decide-for-actor';
import type { AppPermission } from './permission-catalog';

type PermissionRequest = {
  readonly db: SqlClient;
  readonly auth: AppAuth | null;
  readonly permission: AppPermission;
  readonly nowMs: number;
};

function permissionDecision(args: PermissionRequest) {
  return decideForActor(args.db, {
    identity: {
      actorId: args.auth?.myId ?? '',
      accountId: args.auth?.accountId ?? null,
      isAnon: args.auth?.isAnon ?? true,
    },
    key: args.permission,
    nowMs: args.nowMs,
    clientAtMs: args.nowMs,
  });
}

export async function requirePermission(
  args: PermissionRequest
): Promise<void> {
  if (!(await permissionDecision(args)).allowed) {
    throw new UnauthorizedError(`Permission denied: ${args.permission}`);
  }
}
