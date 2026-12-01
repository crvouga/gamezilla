import { IDP_PROVIDER_APPLE } from '@pkgs/auth-inhouse-shared-ts/auth-constants';
import type { AfterUserChangeCommitted } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { Context } from 'hono';
import type { AppleNotification } from './apple-notifications';
import { verifyAppleNotification } from './apple-notifications';
import type { AuthAppCtx } from './create-auth-app-types';
import { IdentityRepository } from './identity-repository';
import { IdpRepository } from './idp-repository';
import { syncUserProfile } from './user-profile-sync';

type ApplyResult =
  | {
      readonly result: 'applied';
      readonly afterCommit: AfterUserChangeCommitted | null;
    }
  | { readonly result: 'replayed' | 'unknown_identity' };

async function apply(
  ctx: AuthAppCtx,
  event: AppleNotification
): Promise<ApplyResult> {
  return await ctx.deps.getSql().transaction(async (tx) => {
    const { clock, createId, secret } = ctx.deps;
    const identities = new IdentityRepository(tx, clock, createId);
    const users = new IdpRepository(tx, clock, createId, secret);
    const seen = await identities.seenEvent({
      provider: IDP_PROVIDER_APPLE,
      jti: event.jti,
      type: event.type,
      providerUserId: event.sub,
    });
    if (seen) return { result: 'replayed' };
    const identity = await identities.find(IDP_PROVIDER_APPLE, event.sub);
    if (identity === null) return { result: 'unknown_identity' };
    if (event.type === 'consent-revoked') {
      await users.deleteSessionsForUser(identity.userId);
      return { result: 'applied', afterCommit: null };
    }
    if (event.type === 'account-delete') {
      await identities.removeIdentity(IDP_PROVIDER_APPLE, event.sub);
      const left = await identities.listForUser(identity.userId);
      if (left.length === 0) await users.deleteSessionsForUser(identity.userId);
      else
        await syncUserProfile({ users, identities, userId: identity.userId });
    } else {
      await identities.setForwarding(
        IDP_PROVIDER_APPLE,
        event.sub,
        event.type === 'email-enabled'
      );
    }
    const afterCommit =
      (await ctx.deps.onUserChanged?.(identity.userId, tx)) ?? null;
    return { result: 'applied', afterCommit };
  });
}

export async function handleAppleNotification(
  c: Context,
  ctx: AuthAppCtx
): Promise<Response> {
  const apple = ctx.oauth.apple;
  if (apple === null) return c.json({ error: 'provider_disabled' }, 404);
  const raw: unknown = await c.req.json().catch(() => null);
  const payload =
    raw !== null && typeof raw === 'object'
      ? (raw as Record<string, unknown>)['payload']
      : undefined;
  if (typeof payload !== 'string') {
    return c.json({ error: 'invalid_payload' }, 400);
  }
  let event: AppleNotification;
  try {
    event = await verifyAppleNotification(apple, payload);
  } catch {
    return c.json({ error: 'invalid_signature' }, 401);
  }
  const applied = await apply(ctx, event);
  if (applied.result === 'applied') await applied.afterCommit?.();
  return c.json({ ok: true, result: applied.result }, 200);
}
