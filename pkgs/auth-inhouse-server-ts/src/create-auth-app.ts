import { SYNTHETIC_MONITOR_CODE_PATH } from '@pkgs/auth-inhouse-shared-ts/synthetic-monitor';
import { defineInteractiveReturn } from '@pkgs/notification-adapter-shared-ts/notification-route';
import { Hono } from 'hono';
import { appleNotificationRoute } from './apple-notification-route';
import {
  handleGetSession,
  handleSessionExchange,
  handleSignOut,
  handleSignOutAll,
} from './auth-route-handlers';
import type { AuthAppCtx, CreateAuthAppDeps } from './create-auth-app-types';
import { createEmailLinkAuthApp } from './email-link-auth';
import {
  handleCreateSeparate,
  handleLinkTicket,
  handleListIdentities,
  handleUnlink,
} from './identity-handlers';
import { handleOauthCallback, handleOauthLaunch } from './oauth-handlers';
import { reconcileAppleNotification } from './reconcile-apple-notification';
import { createOauthProviders } from './registry';
import { handleSyntheticMonitorCode } from './synthetic-monitor';

export function createAuthApp(deps: CreateAuthAppDeps): Hono {
  const ctx: AuthAppCtx = {
    deps,
    oauth: createOauthProviders({
      config: deps.providers,
      http: deps.http,
      clock: deps.clock,
    }),
  };
  const app = new Hono();
  app.route('/auth/email', createEmailLinkAuthApp(deps));

  app.get('/auth/providers', (c) =>
    c.json({
      providers: ctx.oauth.enabled,
      emailLinks: deps.emailLinks !== undefined,
    })
  );
  app.get('/auth/oauth/launch', (c) => handleOauthLaunch(c, ctx));
  app.on(
    ['GET', 'POST'],
    '/auth/callback/:provider',
    defineInteractiveReturn(
      'the browser of the person signing in carries the authorization code back and shows them the result; a lost return leaves them signed out and they sign in again',
      (c) => handleOauthCallback(c, ctx)
    )
  );
  app.post('/auth/session', (c) => handleSessionExchange(c, ctx));
  app.get('/auth/session', (c) => handleGetSession(c, ctx));
  app.post('/auth/sign-out', (c) => handleSignOut(c, ctx));
  app.post('/auth/sign-out-all', (c) => handleSignOutAll(c, ctx));
  app.get('/auth/identities', (c) => handleListIdentities(c, ctx));
  app.post('/auth/identities/unlink', (c) => handleUnlink(c, ctx));
  app.post('/auth/link/ticket', (c) => handleLinkTicket(c, ctx));
  app.post('/auth/link/separate', (c) => handleCreateSeparate(c, ctx));
  app.post(
    '/auth/apple/notifications',
    appleNotificationRoute(ctx.oauth.apple, reconcileAppleNotification(deps))
  );
  app.post(SYNTHETIC_MONITOR_CODE_PATH, (c) =>
    handleSyntheticMonitorCode(c, ctx)
  );

  return app;
}
