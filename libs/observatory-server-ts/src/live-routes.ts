import { zValidator } from '@hono/zod-validator';
import {
  LIVE_FRAME_MAX_CHARS,
  liveFrameSchema,
  liveHeartbeatSchema,
} from '@libs/observatory-shared-ts/live-session';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { LiveDevice } from './live-sessions';
import type { ObservatoryPorts } from './ports';
import { UserObservatory } from './user-observatory';

export type LiveReportRouteDeps = {
  readonly getDb: () => SqlClient;
  readonly ports: ObservatoryPorts;
  readonly identify: (request: Request) => Promise<LiveDevice | null>;
};

export function createLiveReportRoutes(deps: LiveReportRouteDeps) {
  const live = () => new UserObservatory(deps.getDb(), deps.ports);
  const device = async (request: Request) => deps.identify(request);
  return new Hono()
    .use('*', bodyLimit({ maxSize: LIVE_FRAME_MAX_CHARS * 2 + 1024 }))
    .post('/heartbeat', zValidator('json', liveHeartbeatSchema), async (c) => {
      const app = await device(c.req.raw);
      if (app === null) return c.json({ error: 'Sign-in required' }, 401);
      return c.json(await live().heartbeat(app, c.req.valid('json')));
    })
    .post('/end', async (c) => {
      const app = await device(c.req.raw);
      if (app === null) return c.json({ error: 'Sign-in required' }, 401);
      await live().end(app);
      return c.json({ ended: true as const });
    })
    .post('/frame', zValidator('json', liveFrameSchema), async (c) => {
      const app = await device(c.req.raw);
      if (app === null) return c.json({ error: 'Sign-in required' }, 401);
      return c.json({ kept: await live().frame(app, c.req.valid('json')) });
    });
}

export type LiveReportRPC = ReturnType<typeof createLiveReportRoutes>;
