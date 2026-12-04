import type { BearerTokenStore } from '@pkgs/auth-inhouse-shared-ts/bearer-token-store';
import type { SignInOptions } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { AUTH_ERROR } from '@pkgs/auth-root-shared-ts/auth-error-code';
import type { AuthSessionStore } from '@pkgs/auth-root-shared-ts/auth-session-state';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import {
  AUTH_NETWORK_ERROR,
  AUTH_SSO_CANCELLED_ERROR,
  AUTH_SSO_POPUP_BLOCKED_ERROR,
  apiUrl,
  buildOauthLaunchUrl,
  isPopupBlockedError,
  postJson,
  sessionBodyOf,
} from './auth-client-http';
import type { CallbackOutcome } from './auth-errors';
import { readCallbackOutcome } from './auth-errors';

export type OpenAuthSessionResult = {
  readonly type: 'success' | 'cancel' | 'dismiss' | 'locked';
  readonly url?: string | null;
};

export type OpenAuthSession = (
  authorizationUrl: string,
  callbackUrl: string
) => Promise<OpenAuthSessionResult>;

export type AuthClientAdapterConfig = {
  readonly baseURL: string;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly fetch: HttpFetch;
  readonly bearerStore: BearerTokenStore;
  readonly openAuthSession?: OpenAuthSession;
  readonly callbackUrl: string;
};

export type SignInCtx = {
  readonly config: AuthClientAdapterConfig;
  readonly bearerStore: BearerTokenStore;
  readonly callbackUrl: string;
  readonly session: AuthSessionStore;
};

const FAILURE_DETAIL_MAX_CHARS = 200;

function failureDetailOf(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > FAILURE_DETAIL_MAX_CHARS
    ? `${trimmed.slice(0, FAILURE_DETAIL_MAX_CHARS)}…`
    : trimmed;
}

async function signInHttpFailureMessage(res: Response): Promise<string> {
  const detail = await res.text().then(failureDetailOf, () => '');
  if (detail.length > 0) {
    return `${AUTH_NETWORK_ERROR} (${String(res.status)}: ${detail})`;
  }
  return `${AUTH_NETWORK_ERROR} (${String(res.status)})`;
}

export async function persistSessionFromResponse(
  ctx: SignInCtx,
  res: Response
): Promise<void> {
  ctx.bearerStore.captureFromResponse(res);
  if (!res.ok) {
    throw new Error(await signInHttpFailureMessage(res));
  }
  const { token } = sessionBodyOf(await res.json());
  if (token !== undefined && token.length > 0) {
    await ctx.bearerStore.write(token);
  }
  await ctx.session.refresh();
}

export async function exchangeCode(
  ctx: SignInCtx,
  code: string
): Promise<void> {
  const res = await postJson(
    ctx.config.fetch,
    apiUrl(ctx.config.baseURL, '/auth/session'),
    { code }
  );
  await persistSessionFromResponse(ctx, res);
}

function blockedAware(err: unknown): never {
  if (isPopupBlockedError(err)) throw new Error(AUTH_SSO_POPUP_BLOCKED_ERROR);
  throw err;
}

export async function runOauthSession(
  ctx: SignInCtx,
  launchUrl: string,
  beforeWait: () => Promise<void> = async () => undefined
): Promise<CallbackOutcome> {
  const open = ctx.config.openAuthSession;
  if (open === undefined) {
    throw new Error('openAuthSession is required for OAuth sign-in');
  }
  let sessionPromise: Promise<OpenAuthSessionResult>;
  try {
    sessionPromise = open(launchUrl, ctx.callbackUrl);
  } catch (err) {
    return blockedAware(err);
  }
  await beforeWait();
  let result: OpenAuthSessionResult;
  try {
    result = await sessionPromise;
  } catch (err) {
    return blockedAware(err);
  }
  if (result.type === 'locked') throw new Error(AUTH_SSO_POPUP_BLOCKED_ERROR);
  if (result.type !== 'success' || result.url == null) return { kind: 'none' };
  return readCallbackOutcome(result.url);
}

export function codeOrThrow(outcome: CallbackOutcome): string {
  if (outcome.kind === 'code') return outcome.code;
  if (outcome.kind === 'none') throw new Error(AUTH_SSO_CANCELLED_ERROR);
  if (outcome.kind === 'error' && outcome.error.code === AUTH_ERROR.cancelled) {
    throw new Error(AUTH_SSO_CANCELLED_ERROR);
  }
  throw outcome.error;
}

export async function signInOauth(
  ctx: SignInCtx,
  provider: OauthProviderId,
  options: SignInOptions = {}
): Promise<void> {
  const launchUrl = buildOauthLaunchUrl({
    baseURL: ctx.config.baseURL,
    provider,
    callbackUrl: ctx.callbackUrl,
    pendingLink: options.pendingLink,
  });
  const outcome = await runOauthSession(ctx, launchUrl, () =>
    ctx.bearerStore.clear()
  );
  await exchangeCode(ctx, codeOrThrow(outcome));
}
