import type { BearerTokenStore } from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import { IDP_PROVIDER_LABEL } from '@pkgs/auth-inhouse-shared-ts/provider-label';
import type {
  AuthClientPort,
  GetFreshTokenOptions,
} from '@pkgs/auth-root-shared-ts/auth-client-port';
import type {
  AuthSessionState,
  AuthSessionStore,
} from '@pkgs/auth-root-shared-ts/auth-session-state';
import { AUTH_SESSION_INITIAL } from '@pkgs/auth-root-shared-ts/auth-session-state';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { apiUrl, sessionBodyOf, toVerified } from './auth-client-http';
import { createLinkingOps } from './auth-client-linking';
import type { AuthClientAdapterConfig, SignInCtx } from './auth-client-oauth';
import { codeOrThrow, exchangeCode, signInOauth } from './auth-client-oauth';
import { readCallbackOutcome } from './auth-errors';
import {
  emailLinkTokenIn,
  requestEmailLink,
  retireReplacedSession,
  signInWithEmailLink,
} from './email-link-auth-client';
import {
  createSignOutRevocations,
  SIGN_OUT_UNCONFIRMED_ERROR,
  type SignOutRevocations,
} from './sign-out-revocations';

const SESSION_CAPTURE_RESUME_MS = 500;

async function loadSessionState(args: {
  readonly fetch: HttpFetch;
  readonly baseURL: string;
  readonly bearerStore: BearerTokenStore;
}): Promise<AuthSessionState> {
  const token = await args.bearerStore.read();
  if (token === null) {
    return { session: null, isHydrated: true, error: null };
  }
  try {
    const res = await args.fetch(apiUrl(args.baseURL, '/auth/session'), {
      method: 'GET',
      headers: { authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      await clearBearerOnUnauthorizedSession(args.bearerStore, res.status);
      return { session: null, isHydrated: true, error: null };
    }
    const sessionBody = sessionBodyOf(await res.json());
    return { session: toVerified(sessionBody), isHydrated: true, error: null };
  } catch (err) {
    return {
      session: null,
      isHydrated: true,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

function createAuthSessionStore(args: {
  readonly fetch: HttpFetch;
  readonly baseURL: string;
  readonly bearerStore: BearerTokenStore;
  readonly beforeRefresh: () => void;
}): AuthSessionStore & { fail(error: Error): void } {
  const listeners = new Set<() => void>();
  let state: AuthSessionState = AUTH_SESSION_INITIAL;
  let generation = 0;
  const publish = (next: AuthSessionState): void => {
    state = next;
    for (const listener of listeners) listener();
  };
  return {
    fail(error) {
      generation += 1;
      publish({ session: null, isHydrated: true, error });
    },
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async refresh() {
      args.beforeRefresh();
      generation += 1;
      const mine = generation;
      const next = await loadSessionState(args);
      if (mine !== generation) return;
      if (next.error !== null && state.session !== null) return;
      publish(next);
    },
  };
}

export async function clearBearerOnUnauthorizedSession(
  bearerStore: BearerTokenStore,
  status: number
): Promise<void> {
  if (status === 401 || status === 403) {
    await bearerStore.clear();
  }
}

function createSignOut(args: {
  readonly bearerStore: BearerTokenStore;
  readonly session: AuthSessionStore;
  readonly revocations: SignOutRevocations;
  readonly timers: Timers;
}): () => Promise<void> {
  const { bearerStore, session, revocations, timers } = args;
  return async () => {
    bearerStore.setSuppressCapture(true);
    const token = await bearerStore.read();
    if (token !== null) await bearerStore.holdRevocation(token);
    bearerStore.clearSync();
    await session.refresh();
    try {
      await revocations.flush();
    } finally {
      await bearerStore.clear();
      await session.refresh();
      timers.setTimeout(() => {
        bearerStore.setSuppressCapture(false);
      }, SESSION_CAPTURE_RESUME_MS);
    }
    if (
      token !== null &&
      (await bearerStore.pendingRevocations()).includes(token)
    ) {
      throw new Error(SIGN_OUT_UNCONFIRMED_ERROR);
    }
  };
}

async function completeRedirect(ctx: SignInCtx, href: string): Promise<void> {
  if (emailLinkTokenIn(href) !== null) {
    await signInWithEmailLink(ctx, href);
    return;
  }
  const code = codeOrThrow(readCallbackOutcome(href));
  const previous = await ctx.bearerStore.read();
  await exchangeCode(ctx, code);
  await retireReplacedSession(ctx, previous);
}

async function completeHostedRedirect(
  ctx: SignInCtx,
  session: AuthSessionStore & { fail(error: Error): void },
  href?: string
): Promise<void> {
  const target =
    href ??
    (typeof globalThis.location !== 'undefined'
      ? globalThis.location.href
      : undefined);
  if (target === undefined) return;
  try {
    await completeRedirect(ctx, target);
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    session.fail(error);
    throw error;
  }
}

export function createInhouseAuthClient(
  config: AuthClientAdapterConfig
): AuthClientPort {
  const { bearerStore, callbackUrl } = config;
  const revocations = createSignOutRevocations({
    fetch: config.fetch,
    baseURL: config.baseURL,
    timers: config.timers,
    bearerStore,
  });
  const session = createAuthSessionStore({
    fetch: config.fetch,
    baseURL: config.baseURL,
    bearerStore,
    beforeRefresh: () => {
      void revocations.flush();
    },
  });
  void revocations.flush();
  const ctx: SignInCtx = { config, bearerStore, callbackUrl, session };
  const linkingOps = createLinkingOps(ctx, config.clock);
  const signOut = createSignOut({
    bearerStore,
    session,
    revocations,
    timers: config.timers,
  });

  return {
    provider: IDP_PROVIDER_LABEL,
    session,
    requestEmailLink: (email, options) => requestEmailLink(ctx, email, options),
    signInWithEmailLink: (link) => signInWithEmailLink(ctx, link),
    async signIn(provider, options) {
      await signInOauth(ctx, provider, options);
    },
    signOut,
    async signOutEverywhere() {
      await linkingOps.signOutEverywhere();
      await signOut();
    },
    listIdentities: async () => linkingOps.listIdentities(),
    prepareLink: async () => linkingOps.prepareLink(),
    linkProvider: async (provider) => linkingOps.linkProvider(provider),
    unlinkProvider: async (provider) => linkingOps.unlinkProvider(provider),
    createSeparateAccount: async (pendingLinkToken) =>
      linkingOps.createSeparateAccount(pendingLinkToken),
    async getFreshToken(options?: GetFreshTokenOptions) {
      if (options?.skipCache === true) await session.refresh();
      return bearerStore.read();
    },
    completeHostedAuthRedirect: (href) =>
      completeHostedRedirect(ctx, session, href),
  };
}
