import { oauthNavigation } from '@pkgs/auth-inhouse-shared-ts/oauth-navigation';
import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';

import { AUTH_SSO_POPUP_BLOCKED_ERROR } from './auth-client-http';
import type {
  OpenAuthSession,
  OpenAuthSessionResult,
} from './auth-client-oauth';
import type { HeadlessButton, HeadlessForm } from './headless-form';
import { formSubmitBody, parseForms } from './headless-form';

export type InProcessOpenAuthSessionFault =
  | 'cancel'
  | 'dismiss'
  | 'blocked'
  | null;

export type InProcessOpenAuthSessionConfig = {
  readonly fetch: HttpFetch;
  readonly account: { readonly email: string };
  readonly consent?: 'allow' | 'deny';
  readonly answers?: Readonly<Record<string, string>>;
  readonly fault?: InProcessOpenAuthSessionFault;
  readonly jar?: AuthCookieJar;
};

const MAX_HOPS = 12;

export function createInProcessOpenAuthSession(
  config: InProcessOpenAuthSessionConfig
): OpenAuthSession {
  return async (authorizationUrl, callbackUrl) => {
    const faulted = faultResult(config.fault);
    if (faulted !== null) return faulted;
    return await walk(config, authorizationUrl, callbackUrl);
  };
}

function faultResult(
  fault: InProcessOpenAuthSessionFault | undefined
): OpenAuthSessionResult | null {
  if (fault === 'blocked') throw new Error(AUTH_SSO_POPUP_BLOCKED_ERROR);
  if (fault === 'cancel') return { type: 'cancel' };
  if (fault === 'dismiss') return { type: 'dismiss' };
  return null;
}

export type AuthCookieJar = {
  header(url: string): string;
  absorb(url: string, response: Response): void;
};

export function createAuthCookieJar(): AuthCookieJar {
  const hosts = new Map<string, Map<string, string>>();
  const hostOf = (url: string): string => new URL(url).host;
  return {
    header: (url) =>
      [...(hosts.get(hostOf(url)) ?? new Map<string, string>())]
        .map(([name, value]) => `${name}=${value}`)
        .join('; '),
    absorb(url, response) {
      const host = hostOf(url);
      const jar = hosts.get(host) ?? new Map<string, string>();
      for (const raw of response.headers.getSetCookie()) {
        const pair = raw.split(';')[0] ?? '';
        const at = pair.indexOf('=');
        if (at > 0) jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
      hosts.set(host, jar);
    },
  };
}

type Submission = {
  readonly form: HeadlessForm;
  readonly button: HeadlessButton | null;
};

function formWith(
  forms: readonly HeadlessForm[],
  matches: (button: HeadlessButton) => boolean
): Submission | null {
  for (const form of forms) {
    const button = form.buttons.find(matches);
    if (button !== undefined) return { form, button };
  }
  return null;
}

function pickSubmission(
  forms: readonly HeadlessForm[],
  email: string,
  consent: 'allow' | 'deny'
): Submission | null {
  const first = forms[0];
  return (
    formWith(forms, (button) => button.content.includes(email)) ??
    formWith(forms, (button) => button.value === consent) ??
    formWith(forms, (button) => button.value === 'deny') ??
    (first === undefined
      ? null
      : { form: first, button: first.buttons.at(-1) ?? null })
  );
}

function typedFields(
  form: HeadlessForm,
  config: InProcessOpenAuthSessionConfig
): Record<string, string> {
  const typed: Record<string, string> = {};
  for (const name of form.inputNames) {
    if (name === 'email') typed[name] = config.account.email;
  }
  return { ...typed, ...config.answers };
}

type Hop = { readonly url: string; readonly init?: RequestInit };

function submitHop(args: {
  readonly submission: Submission;
  readonly base: string;
  readonly config: InProcessOpenAuthSessionConfig;
}): Hop {
  const { form, button } = args.submission;
  const body = formSubmitBody({
    form,
    typed: typedFields(form, args.config),
    button,
  });
  const action = new URL(form.action, args.base).toString();
  if (form.method === 'get') {
    return { url: `${action}?${body}`, init: { method: 'GET' } };
  }
  return {
    url: action,
    init: {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    },
  };
}

async function walk(
  config: InProcessOpenAuthSessionConfig,
  authorizationUrl: string,
  callbackUrl: string
): Promise<OpenAuthSessionResult> {
  const jar = config.jar ?? createAuthCookieJar();
  let hop: Hop = { url: authorizationUrl };
  for (let step = 0; step < MAX_HOPS; step += 1) {
    const headers = new Headers(hop.init?.headers);
    const cookies = jar.header(hop.url);
    if (cookies.length > 0) headers.set('cookie', cookies);
    const response = await config.fetch(hop.url, {
      ...hop.init,
      headers,
      redirect: 'manual',
    });
    jar.absorb(hop.url, response);
    const navigation = oauthNavigation(response, hop.url);
    if (navigation !== null) {
      const next = navigation.url.href;
      await response.body?.cancel();
      if (next.startsWith(callbackUrl)) return { type: 'success', url: next };
      hop = navigation.preserveMethod ? { ...hop, url: next } : { url: next };
      continue;
    }
    if (!response.ok) return { type: 'cancel' };
    const submission = pickSubmission(
      parseForms(await response.text()),
      config.account.email,
      config.consent ?? 'allow'
    );
    if (submission === null) return { type: 'cancel' };
    hop = submitHop({ submission, base: hop.url, config });
  }
  return { type: 'cancel' };
}

export function mapOpenAuthSessionError(
  err: unknown
): OpenAuthSessionResult | never {
  if (err instanceof Error && err.message === AUTH_SSO_POPUP_BLOCKED_ERROR) {
    throw err;
  }
  throw err;
}
