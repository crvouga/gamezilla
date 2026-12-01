import { IDP_PROVIDER_APPLE } from '@pkgs/auth-inhouse-shared-ts/auth-constants';
import type { Reconcile } from '@pkgs/notification-adapter-shared-ts/notification-route';
import type { AppleNotification } from './apple-notifications';
import type { CreateAuthAppDeps } from './create-auth-app-types';
import { IdentityRepository } from './identity-repository';
import { IdpRepository } from './idp-repository';
import { syncUserProfile } from './user-profile-sync';

type ApplyResult =
  | { readonly result: 'applied'; readonly changedUserId: string | null }
  | { readonly result: 'replayed' | 'unknown_identity' };

async function apply(
  deps: CreateAuthAppDeps,
  event: AppleNotification
): Promise<ApplyResult> {
  return await deps.getSql().transaction(async (tx) => {
    const { clock, createId, secret } = deps;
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
      return { result: 'applied', changedUserId: null };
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
    return { result: 'applied', changedUserId: identity.userId };
  });
}

export type AppleNotificationOutcome = ApplyResult['result'];

export type ReconcileAppleNotification = Reconcile<
  AppleNotification,
  AppleNotificationOutcome
>;

export function reconcileAppleNotification(
  deps: CreateAuthAppDeps
): ReconcileAppleNotification {
  return async (event) => {
    const applied = await apply(deps, event);
    if (applied.result === 'applied' && applied.changedUserId !== null) {
      await deps.onUserChanged?.(applied.changedUserId);
    }
    return applied.result;
  };
}
