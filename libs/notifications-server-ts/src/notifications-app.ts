import type { MiddlewareHandler } from 'hono';

import { createNotificationsApp } from './app';
import type { NotificationsRequestContext } from './notifications-context';

export type NotificationsAppOptions = {
  readonly requireAuth: MiddlewareHandler;
  readonly requestContext: () => NotificationsRequestContext;
  readonly now: () => number;
};

export class NotificationsApp {
  ready(): Promise<void> {
    return Promise.resolve();
  }

  app(opts: NotificationsAppOptions) {
    return createNotificationsApp({
      requireAuth: opts.requireAuth,
      requestContext: opts.requestContext,
      now: opts.now,
    });
  }
}
