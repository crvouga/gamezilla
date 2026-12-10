import { API_PATH_PREFIX } from '@libs/app-root-shared-ts/auth-provider';
import { requireRequestStore } from '@libs/app-root-shared-ts/request-scope';
import type { ApiHonoEnv } from '@libs/auth-shared-ts/api-hono-env';
import { appAuth } from '@libs/auth-shared-ts/auth-context';
import { dailyBugReportLimitOnServer } from '@libs/permissions-server-ts/daily-bug-report-limit';
import { DAILY_BUG_REPORT_LIMIT_PATH } from '@pkgs/feedback-shared-ts/bug-report';
import { Hono } from 'hono';

export function createDailyBugReportLimitApp(): Hono<ApiHonoEnv> {
  return new Hono<ApiHonoEnv>().get(
    DAILY_BUG_REPORT_LIMIT_PATH.slice(API_PATH_PREFIX.length),
    async (c) => {
      const { sqlClient, sessionAuth, clock } = requireRequestStore();
      const actor = appAuth(
        await sessionAuth.resolveAuthContext(sqlClient, c.req.raw)
      );
      const limit = await dailyBugReportLimitOnServer(sqlClient, {
        actor,
        nowMs: clock.now(),
      });
      return c.json({ limit }, 200, { 'Cache-Control': 'no-store' });
    }
  );
}
