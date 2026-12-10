import { limitForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { LIMIT } from '@libs/permissions-shared-ts/permission-catalog';
import type { AccessIdentity } from '@libs/permissions-shared-ts/read-access';
import { DAILY_BUG_REPORT_LIMIT } from '@pkgs/feedback-shared-ts/bug-report';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';

export async function dailyBugReportLimitOnServer(
  db: Pick<SqlClient, 'query'>,
  args: {
    readonly actor: {
      readonly deviceId: string;
      readonly accountId: string | null;
      readonly isAnon: boolean;
    } | null;
    readonly nowMs: number;
  }
): Promise<number | null> {
  const { actor } = args;
  if (actor === null) return DAILY_BUG_REPORT_LIMIT;
  const identity: AccessIdentity = {
    actorId: actor.deviceId,
    accountId: actor.accountId,
    isAnon: actor.isAnon || actor.accountId === null,
  };
  const limit = await limitForActor(db, {
    identity,
    limit: LIMIT.bugReportsPerDay,
    nowMs: args.nowMs,
  });
  return limit === undefined ? DAILY_BUG_REPORT_LIMIT : limit;
}
