import { decideGrantsForActor } from '@libs/permissions-shared-ts/decide-for-actor';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import type { AccessReader } from '@libs/permissions-shared-ts/read-access';
import {
  type BugReporterTrust,
  DAILY_BUG_REPORT_LIMITS,
} from '@pkgs/feedback-shared-ts/bug-report';

type BugReporter = {
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
};

export async function bugReporterTrustOnServer(
  db: AccessReader,
  args: { readonly actor: BugReporter | null; readonly nowMs: number }
): Promise<BugReporterTrust> {
  const { actor } = args;
  if (actor === null || actor.isAnon || actor.accountId === null)
    return 'guest';
  const granted = await decideGrantsForActor(db, {
    identity: {
      actorId: actor.deviceId,
      accountId: actor.accountId,
      isAnon: false,
    },
    keys: [PERMISSION.adminAccess],
    nowMs: args.nowMs,
    clientAtMs: args.nowMs,
  });
  return granted.includes(PERMISSION.adminAccess) ? 'developer' : 'member';
}

export async function dailyBugReportLimitOnServer(
  db: AccessReader,
  args: { readonly actor: BugReporter | null; readonly nowMs: number }
): Promise<number | null> {
  return DAILY_BUG_REPORT_LIMITS[await bugReporterTrustOnServer(db, args)];
}
