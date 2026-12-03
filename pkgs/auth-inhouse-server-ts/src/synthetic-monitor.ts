import { AUTH_CALLBACK_PARAM } from '@pkgs/auth-inhouse-shared-ts/auth-constants';
import { hashAuthSecret } from '@pkgs/auth-inhouse-shared-ts/token-hash';
import { isTrustedCallbackUrl } from '@pkgs/auth-inhouse-shared-ts/trusted-origins';
import type { Context } from 'hono';
import { readBearer, readStringField, repo } from './auth-route-handlers';
import type { AuthAppCtx } from './create-auth-app-types';
import {
  createMonitorContinuation,
  readMonitorContinuation,
} from './synthetic-monitor-continuation';

export type SyntheticMonitorConfig = {
  readonly token: string;
};

const MONITOR_NAMESPACE = 'synthetic-monitor:';
export function isSyntheticMonitor(id: string): boolean {
  return id.startsWith(MONITOR_NAMESPACE);
}
export const SYNTHETIC_MONITOR_PROVIDER = 'synthetic-monitor';

function digestsEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function monitorTokenMatches(
  secret: string,
  monitor: SyntheticMonitorConfig | undefined,
  presented: string
): boolean {
  const expected = monitor?.token ?? '';
  if (expected.length === 0) return false;
  return digestsEqual(
    hashAuthSecret(secret, presented),
    hashAuthSecret(secret, expected)
  );
}

async function monitorUser(
  ctx: AuthAppCtx,
  raw: unknown,
  callbackUrl: string
): Promise<string | null> {
  const r = repo(ctx.deps);
  if (
    raw !== null &&
    typeof raw === 'object' &&
    Reflect.has(raw, 'continuationToken')
  ) {
    const token = readStringField(raw, 'continuationToken');
    const id = await readMonitorContinuation(ctx, token, callbackUrl);
    if (id === null || !isSyntheticMonitor(id)) return null;
    return (await r.findUserById(id)) === null ? null : id;
  }
  const id = `${MONITOR_NAMESPACE}${ctx.deps.createId()}`;
  const peer =
    raw !== null &&
    typeof raw === 'object' &&
    Reflect.get(raw, 'peer') === true;
  await r.insertUser({
    id,
    email: null,
    name: peer ? 'Synthetic Monitor Peer' : 'Synthetic Monitor',
    image: null,
  });
  return id;
}

export async function handleSyntheticMonitorCode(
  c: Context,
  ctx: AuthAppCtx
): Promise<Response> {
  if (ctx.deps.syntheticMonitor === undefined) {
    return c.json({ error: 'not_found' }, 404);
  }
  const presented = readBearer(c.req.header('authorization'));
  if (
    presented === null ||
    !monitorTokenMatches(ctx.deps.secret, ctx.deps.syntheticMonitor, presented)
  ) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  const raw: unknown = await c.req.json().catch(() => null);
  const callbackUrl = readStringField(raw, 'callbackUrl');
  if (
    callbackUrl.length === 0 ||
    !isTrustedCallbackUrl(callbackUrl, ctx.deps.trustedOrigins)
  ) {
    return c.json({ error: 'invalid_callback_url' }, 400);
  }
  const userId = await monitorUser(ctx, raw, callbackUrl);
  if (userId === null)
    return c.json({ error: 'invalid_monitor_continuation' }, 400);
  const r = repo(ctx.deps);
  const { state } = await r.createOauthState({
    provider: SYNTHETIC_MONITOR_PROVIDER,
    callbackUrl,
    intent: 'sign_in',
    linkUserId: null,
    pendingLinkId: null,
  });
  const oauthState = await r.findOauthStateByState(state);
  if (oauthState === null) {
    return c.json({ error: 'state_missing' }, 500);
  }
  const code = await r.attachExchangeCode({
    stateId: oauthState.id,
    userId,
  });
  const redirect = new URL(callbackUrl);
  redirect.searchParams.set(AUTH_CALLBACK_PARAM.code, code);
  return c.json(
    {
      redirectUrl: redirect.toString(),
      continuationToken: await createMonitorContinuation(
        ctx,
        userId,
        callbackUrl
      ),
    },
    200
  );
}
