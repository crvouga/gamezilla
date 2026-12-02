import type { Hono } from 'hono';
import type { NotificationsRequestContext } from './notifications-context';
import {
  archiveInteraction,
  dismissInteraction,
  listInteractions,
  markAllInteractionsRead,
  markInteractionRead,
  performNotificationAction,
} from './service';

type InboxFilter = 'all' | 'archived' | 'action_required';

function parseInboxFilter(raw: string | undefined): InboxFilter {
  return raw === 'archived' || raw === 'action_required' ? raw : 'all';
}

function parseInboxLimit(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.length === 0) return undefined;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function registerListRoute(
  app: Hono,
  requestContext: () => NotificationsRequestContext
): void {
  app.get('/notifications', async (c) => {
    const { sql, actorId } = requestContext();
    const cursor = c.req.query('cursor');
    const limit = parseInboxLimit(c.req.query('limit'));
    const page = await listInteractions(sql, {
      userId: actorId,
      filter: parseInboxFilter(c.req.query('filter')),
      ...(cursor !== undefined && cursor.length > 0 ? { cursor } : {}),
      ...(limit !== undefined ? { limit } : {}),
    });
    return c.json(page);
  });
}

function registerReadStateRoutes(
  app: Hono,
  requestContext: () => NotificationsRequestContext,
  now: () => number
): void {
  app.post('/notifications/read-all', async (c) => {
    const { sql, actorId, inboxChanged } = requestContext();
    await markAllInteractionsRead(sql, actorId, now);
    await inboxChanged();
    return c.json({ ok: true });
  });

  app.post('/notifications/:id/read', async (c) => {
    const { sql, actorId, inboxChanged } = requestContext();
    const interaction = await markInteractionRead(
      sql,
      actorId,
      c.req.param('id'),
      now
    );
    await inboxChanged();
    return c.json({ interaction });
  });

  app.post('/notifications/:id/archive', async (c) => {
    const { sql, actorId, inboxChanged } = requestContext();
    const interaction = await archiveInteraction(
      sql,
      actorId,
      c.req.param('id'),
      now
    );
    await inboxChanged();
    return c.json({ interaction });
  });

  app.post('/notifications/:id/dismiss', async (c) => {
    const { sql, actorId, inboxChanged } = requestContext();
    const interaction = await dismissInteraction(
      sql,
      actorId,
      c.req.param('id'),
      now
    );
    await inboxChanged();
    return c.json({ interaction });
  });
}

function registerActionRoute(
  app: Hono,
  requestContext: () => NotificationsRequestContext
): void {
  app.post('/notifications/:id/actions/:actionId', async (c) => {
    const { sql, actorId } = requestContext();
    const interaction = await performNotificationAction(
      sql,
      actorId,
      c.req.param('id'),
      c.req.param('actionId')
    );
    return c.json({ interaction });
  });
}

export function registerInboxRoutes(
  app: Hono,
  requestContext: () => NotificationsRequestContext,
  now: () => number
): void {
  registerListRoute(app, requestContext);
  registerReadStateRoutes(app, requestContext, now);
  registerActionRoute(app, requestContext);
}
