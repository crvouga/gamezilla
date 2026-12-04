import { AuthFlowError } from '@pkgs/auth-root-client-ts/auth-flow-error';
import type { AuthErrorCode } from '@pkgs/auth-root-shared-ts/auth-error-code';
import { isAuthErrorCode } from '@pkgs/auth-root-shared-ts/auth-error-code';
import type { AuthIdentity } from '@pkgs/auth-root-shared-ts/auth-identity';
import type {
  OauthProviderId,
  SignInMethodId,
} from '@pkgs/auth-root-shared-ts/sign-in-method';
import { isSignInMethodId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  apiUrl,
  buildOauthLaunchUrl,
  postJson,
  recordOf,
} from './auth-client-http';
import type { SignInCtx } from './auth-client-oauth';
import {
  codeOrThrow,
  exchangeCode,
  persistSessionFromResponse,
  runOauthSession,
} from './auth-client-oauth';

const TICKET_MARGIN_MS = 60_000;

export type LinkingOps = {
  listIdentities(): Promise<readonly AuthIdentity[]>;
  prepareLink(): Promise<void>;
  linkProvider(provider: OauthProviderId): Promise<void>;
  unlinkProvider(provider: SignInMethodId): Promise<readonly AuthIdentity[]>;
  createSeparateAccount(pendingLinkToken: string): Promise<void>;
  signOutEverywhere(): Promise<void>;
};

function errorCodeOf(body: unknown): AuthErrorCode | null {
  const raw = recordOf(body)['error'];
  return typeof raw === 'string' && isAuthErrorCode(raw) ? raw : null;
}

function isAuthIdentity(row: unknown): row is AuthIdentity {
  const provider = recordOf(row)['provider'];
  return typeof provider === 'string' && isSignInMethodId(provider);
}

function identitiesOf(body: unknown): readonly AuthIdentity[] {
  const raw: unknown = recordOf(body)['identities'];
  if (!Array.isArray(raw)) return [];
  const rows: readonly unknown[] = raw;
  return rows.filter(isAuthIdentity);
}

async function requireToken(ctx: SignInCtx): Promise<string> {
  const token = await ctx.bearerStore.read();
  if (token === null) throw new Error('auth: not signed in');
  return token;
}

async function jsonOrThrow(res: Response): Promise<unknown> {
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return body;
  const code = errorCodeOf(body);
  if (code !== null) throw new AuthFlowError(code);
  throw new Error(`auth: request failed (${String(res.status)})`);
}

type CachedTicket = {
  readonly value: string;
  readonly expiresAtMs: number;
  readonly bearer: string;
};

type LinkTicketBody = {
  readonly ticket: string;
  readonly expiresAt: string;
};

function linkTicketOf(body: unknown): LinkTicketBody {
  const record = recordOf(body);
  const ticket = record['ticket'];
  const expiresAt = record['expiresAt'];
  if (typeof ticket !== 'string' || typeof expiresAt !== 'string') {
    throw new Error('auth: link ticket response is malformed');
  }
  return { ticket, expiresAt };
}

type TicketCache = {
  fresh(bearer: string): string | null;
  mint(bearer: string): Promise<string>;
  spend(): void;
};

function createTicketCache(ctx: SignInCtx, clock: Clock): TicketCache {
  let ticket: CachedTicket | null = null;
  return {
    fresh: (bearer) =>
      ticket !== null &&
      ticket.bearer === bearer &&
      ticket.expiresAtMs - TICKET_MARGIN_MS > clock.now()
        ? ticket.value
        : null,
    async mint(bearer) {
      const res = await postJson(
        ctx.config.fetch,
        apiUrl(ctx.config.baseURL, '/auth/link/ticket'),
        {},
        bearer
      );
      const body = linkTicketOf(await jsonOrThrow(res));
      ticket = {
        value: body.ticket,
        expiresAtMs: Date.parse(body.expiresAt),
        bearer,
      };
      return body.ticket;
    },
    spend() {
      ticket = null;
    },
  };
}

async function linkWith(
  ctx: SignInCtx,
  provider: OauthProviderId,
  linkTicket: string
): Promise<void> {
  const previous = await ctx.bearerStore.read();
  const outcome = await runOauthSession(
    ctx,
    buildOauthLaunchUrl({
      baseURL: ctx.config.baseURL,
      provider,
      callbackUrl: ctx.callbackUrl,
      linkTicket,
    })
  );
  await exchangeCode(ctx, codeOrThrow(outcome));
  if (previous !== null) {
    await postJson(
      ctx.config.fetch,
      apiUrl(ctx.config.baseURL, '/auth/sign-out'),
      {},
      previous
    );
  }
}

async function fetchIdentities(
  ctx: SignInCtx
): Promise<readonly AuthIdentity[]> {
  const token = await requireToken(ctx);
  const res = await ctx.config.fetch(
    apiUrl(ctx.config.baseURL, '/auth/identities'),
    {
      method: 'GET',
      headers: { authorization: `Bearer ${token}` },
    }
  );
  return identitiesOf(await jsonOrThrow(res));
}

async function unlinkIdentity(
  ctx: SignInCtx,
  provider: SignInMethodId
): Promise<readonly AuthIdentity[]> {
  const res = await postJson(
    ctx.config.fetch,
    apiUrl(ctx.config.baseURL, '/auth/identities/unlink'),
    { provider },
    await requireToken(ctx)
  );
  return identitiesOf(await jsonOrThrow(res));
}

async function moveToSeparateAccount(
  ctx: SignInCtx,
  pendingLinkToken: string
): Promise<void> {
  const res = await postJson(
    ctx.config.fetch,
    apiUrl(ctx.config.baseURL, '/auth/link/separate'),
    { token: pendingLinkToken }
  );
  if (!res.ok) await jsonOrThrow(res);
  await ctx.bearerStore.clear();
  await persistSessionFromResponse(ctx, res);
}

async function signOutAllSessions(ctx: SignInCtx): Promise<void> {
  const res = await postJson(
    ctx.config.fetch,
    apiUrl(ctx.config.baseURL, '/auth/sign-out-all'),
    {},
    await requireToken(ctx)
  );
  await jsonOrThrow(res);
}

export function createLinkingOps(ctx: SignInCtx, clock: Clock): LinkingOps {
  const tickets = createTicketCache(ctx, clock);
  return {
    listIdentities: () => fetchIdentities(ctx),
    async prepareLink() {
      const bearer = await requireToken(ctx);
      if (tickets.fresh(bearer) === null) await tickets.mint(bearer);
    },
    async linkProvider(provider) {
      const bearer = await requireToken(ctx);
      const linkTicket = tickets.fresh(bearer) ?? (await tickets.mint(bearer));
      tickets.spend();
      await linkWith(ctx, provider, linkTicket);
    },
    unlinkProvider: (provider) => unlinkIdentity(ctx, provider),
    createSeparateAccount: (pendingLinkToken) =>
      moveToSeparateAccount(ctx, pendingLinkToken),
    signOutEverywhere: () => signOutAllSessions(ctx),
  };
}
