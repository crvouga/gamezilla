import type { AuthErrorCode } from '@pkgs/auth-root-shared-ts/auth-error-code';
import { AUTH_ERROR } from '@pkgs/auth-root-shared-ts/auth-error-code';
import type { SignInMethodId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { IdentityRow } from './identity-repository';
import { IdentityRepository } from './identity-repository';
import { IdpRepository } from './idp-repository';
import { PendingLinkRepository } from './pending-link-repository';
import type { ProviderIdentity } from './provider-identity';
import { syncUserProfile } from './user-profile-sync';

export type LinkOutcome =
  | {
      readonly kind: 'signed_in';
      readonly userId: string;
      readonly linked: boolean;
      readonly created: boolean;
    }
  | { readonly kind: 'error'; readonly error: AuthErrorCode }
  | {
      readonly kind: 'link_required';
      readonly token: string;
      readonly email: string;
      readonly providers: readonly SignInMethodId[];
      readonly provider: SignInMethodId;
    };

export type LinkerDeps = {
  readonly clock: Clock;
  readonly createId: CreateId;
  readonly secret: string;
};

export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '•••';
  const local = email.slice(0, at);
  const tail = local.length > 2 ? local.slice(-1) : '';
  return `${local.slice(0, 1)}•••${tail}${email.slice(at)}`;
}

function signedIn(
  userId: string,
  flags: { linked?: boolean; created?: boolean } = {}
): LinkOutcome {
  return {
    kind: 'signed_in',
    userId,
    linked: flags.linked ?? false,
    created: flags.created ?? false,
  };
}

function error(code: AuthErrorCode): LinkOutcome {
  return { kind: 'error', error: code };
}

export class IdentityLinker {
  private readonly identities: IdentityRepository;
  private readonly users: IdpRepository;
  private readonly pending: PendingLinkRepository;

  constructor(
    tx: SqlTx,
    private readonly deps: LinkerDeps
  ) {
    this.identities = new IdentityRepository(tx, deps.clock, deps.createId);
    this.users = new IdpRepository(tx, deps.clock, deps.createId, deps.secret);
    this.pending = new PendingLinkRepository(tx, deps);
  }

  private async sync(userId: string): Promise<void> {
    await syncUserProfile({
      users: this.users,
      identities: this.identities,
      userId,
    });
  }

  private async attach(
    userId: string,
    identity: ProviderIdentity
  ): Promise<LinkOutcome> {
    const holder = await this.identities.find(
      identity.provider,
      identity.providerUserId
    );
    if (holder !== null && holder.userId !== userId) {
      return error(AUTH_ERROR.identityAlreadyLinked);
    }
    if (holder !== null) return signedIn(userId);
    const mine = await this.identities.listForUser(userId);
    if (mine.some((row) => row.provider === identity.provider)) {
      return error(AUTH_ERROR.providerAlreadyLinked);
    }
    const owner = await this.identities.insert(userId, identity);
    if (owner !== userId) return error(AUTH_ERROR.identityAlreadyLinked);
    await this.sync(userId);
    return signedIn(userId, { linked: true });
  }

  private async createUser(identity: ProviderIdentity): Promise<LinkOutcome> {
    const userId = this.deps.createId();
    const owner = await this.identities.insert(userId, identity);
    if (owner !== userId) return signedIn(owner);
    await this.users.insertUser({
      id: userId,
      email: identity.email,
      name: identity.name,
      image: identity.picture,
    });
    await this.sync(userId);
    return signedIn(userId, { created: true });
  }

  async link(userId: string, identity: ProviderIdentity): Promise<LinkOutcome> {
    const existing = await this.identities.find(
      identity.provider,
      identity.providerUserId
    );
    if (existing !== null) {
      if (existing.userId !== userId) {
        return error(AUTH_ERROR.identityAlreadyLinked);
      }
      await this.identities.refresh(identity);
      await this.sync(userId);
      return signedIn(userId);
    }
    return await this.attach(userId, identity);
  }

  async signIn(
    identity: ProviderIdentity,
    pendingLinkId: string | null
  ): Promise<LinkOutcome> {
    const existing = await this.identities.find(
      identity.provider,
      identity.providerUserId
    );
    if (pendingLinkId !== null) {
      return await this.confirmPending(identity, existing, pendingLinkId);
    }
    if (existing === null) return await this.signInNew(identity);
    await this.identities.refresh(identity);
    await this.sync(existing.userId);
    return signedIn(existing.userId);
  }

  private async confirmPending(
    identity: ProviderIdentity,
    existing: IdentityRow | null,
    pendingLinkId: string
  ): Promise<LinkOutcome> {
    const pending = await this.pending.findById(pendingLinkId);
    if (pending === null) return error(AUTH_ERROR.expired);
    await this.pending.consume(pending.id);
    if (existing === null || existing.userId !== pending.targetUserId) {
      return error(AUTH_ERROR.linkMismatch);
    }
    await this.identities.refresh(identity);
    return await this.attach(existing.userId, pending.identity);
  }

  private async candidates(identity: ProviderIdentity): Promise<IdentityRow[]> {
    if (identity.email === null || identity.isPrivateEmail) return [];
    const matches = await this.identities.findByEmail(identity.email);
    const out: IdentityRow[] = [];
    for (const row of matches) {
      const theirs = await this.identities.listForUser(row.userId);
      if (!theirs.some((mine) => mine.provider === identity.provider)) {
        out.push(row);
      }
    }
    return out;
  }

  private async signInNew(identity: ProviderIdentity): Promise<LinkOutcome> {
    const matches = await this.candidates(identity);
    const target = matches[0];
    if (target === undefined) return await this.createUser(identity);
    const verified = matches.find((row) => row.emailVerified);
    if (identity.emailVerified && verified !== undefined) {
      return await this.attach(verified.userId, identity);
    }
    return await this.requireLink(target, identity);
  }

  private async requireLink(
    target: IdentityRow,
    identity: ProviderIdentity
  ): Promise<LinkOutcome> {
    const theirs = await this.identities.listForUser(target.userId);
    const providers = [...new Set(theirs.map((row) => row.provider))];
    const token = await this.pending.create({
      targetUserId: target.userId,
      identity,
    });
    return {
      kind: 'link_required',
      token,
      email: maskEmail(target.email ?? ''),
      providers,
      provider: identity.provider,
    };
  }

  async createSeparate(token: string): Promise<LinkOutcome> {
    const pending = await this.pending.findByToken(token);
    if (pending === null) return error(AUTH_ERROR.expired);
    await this.pending.consume(pending.id);
    const existing = await this.identities.find(
      pending.identity.provider,
      pending.identity.providerUserId
    );
    if (existing !== null) return signedIn(existing.userId);
    const userId = this.deps.createId();
    await this.identities.insert(userId, pending.identity);
    await this.users.insertUser({
      id: userId,
      email: pending.identity.email,
      name: pending.identity.name,
      image: pending.identity.picture,
    });
    await this.sync(userId);
    return signedIn(userId, { created: true });
  }
}
