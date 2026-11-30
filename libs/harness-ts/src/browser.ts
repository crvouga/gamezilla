import { HARNESS_SERVER_URL } from '@libs/sub-shared-ts/harness-constants';
import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type {
  OpenAuthSession,
  OpenAuthSessionResult,
} from '@pkgs/auth-inhouse-client-ts/auth-client-oauth';
import { oauthNavigation } from '@pkgs/auth-inhouse-shared-ts/oauth-navigation';
import type { OpenExternalUrl } from '@pkgs/ui-root-client-ts/external-url';
import { type Accessor, createSignal } from 'solid-js';

import { requestHref } from './http-request';

const MAX_HOPS = 12;

export type HarnessBrowserPage =
  | { readonly kind: 'loading'; readonly url: string }
  | { readonly kind: 'document'; readonly url: string; readonly html: string }
  | {
      readonly kind: 'error';
      readonly url: string;
      readonly message: string;
    };

export type HarnessBrowserTab = {
  readonly id: number;
  readonly page: HarnessBrowserPage;
};

export type HarnessBrowser = {
  readonly tab: Accessor<HarnessBrowserTab | null>;
  readonly address: Accessor<string | null>;
  readonly fetch: ServerHttp;
  readonly navigate: (url: string) => void;
  readonly post: (action: string, fields: FormFields) => void;
  readonly setAddress: (url: string) => void;
  readonly close: () => void;
  readonly openAuthSession: OpenAuthSession;
  readonly openExternalUrl: OpenExternalUrl;
  readonly onReturnToApp: (listener: (path: string) => void) => () => void;
};

type PendingAuth = {
  readonly callbackUrl: string;
  readonly resolve: (result: OpenAuthSessionResult) => void;
};

export function browserLookup(
  browsers: ReadonlyMap<string, HarnessBrowser>
): (id: string) => HarnessBrowser {
  return (id) => {
    const browser = browsers.get(id);
    assert.defined(browser, `harness browser missing for ${id}`);
    return browser;
  };
}

function createCookieJar(): {
  header(url: string): string;
  absorb(url: string, response: Response): void;
} {
  const jars = new Map<string, Map<string, string>>();
  const jarOf = (url: string): Map<string, string> => {
    const host = new URL(url).host;
    let jar = jars.get(host);
    if (jar === undefined) {
      jar = new Map();
      jars.set(host, jar);
    }
    return jar;
  };
  return {
    header: (url) =>
      [...jarOf(url)].map(([name, value]) => `${name}=${value}`).join('; '),
    absorb(url, response) {
      for (const raw of response.headers.getSetCookie()) {
        const pair = raw.split(';')[0] ?? '';
        const at = pair.indexOf('=');
        if (at > 0) jarOf(url).set(pair.slice(0, at), pair.slice(at + 1));
      }
    },
  };
}

function withCookies(network: ServerHttp): ServerHttp {
  const jar = createCookieJar();
  return async (input, init) => {
    const url = requestHref(input);
    const headers = new Headers(init?.headers);
    const cookies = jar.header(url);
    if (cookies.length > 0) headers.set('cookie', cookies);
    const response = await network(url, { ...init, headers });
    jar.absorb(url, response);
    return response;
  };
}

function isAppUrl(url: URL, appOrigin: string | null): boolean {
  if (url.origin === appOrigin) return true;
  return url.origin === HARNESS_SERVER_URL && !url.pathname.startsWith('/api/');
}

export type FormFields =
  | Readonly<Record<string, string>>
  | readonly (readonly [string, string])[];

type FormPost = {
  readonly url: URL;
  readonly fields: FormFields;
};

function isHtml(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').includes('text/html');
}

async function landedOn(
  hop: URL | FormPost,
  response: Response
): Promise<HarnessBrowserPage | URL | FormPost> {
  const url = hop instanceof URL ? hop : hop.url;
  const navigation = oauthNavigation(response, url.href);
  if (navigation !== null) {
    await response.body?.cancel();
    return navigation.preserveMethod && !(hop instanceof URL)
      ? { ...hop, url: navigation.url }
      : navigation.url;
  }
  if (isHtml(response)) {
    return { kind: 'document', url: url.href, html: await response.text() };
  }
  await response.body?.cancel();
  return {
    kind: 'error',
    url: url.href,
    message: `${String(response.status)} ${response.statusText}`.trim(),
  };
}

function requestInitFor(hop: URL | FormPost): RequestInit {
  if (hop instanceof URL) return { redirect: 'manual' };
  return {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(
      hop.fields as Record<string, string> | [string, string][]
    ).toString(),
  };
}

function createLiveValue<T>(initial: T): {
  readonly read: Accessor<T>;
  readonly write: (next: T) => void;
} {
  let current = initial;
  const [version, setVersion] = createSignal(0);
  return {
    read: () => {
      version();
      return current;
    },
    write: (next) => {
      current = next;
      setVersion((count) => count + 1);
    },
  };
}

function createAppReturns(): {
  readonly notify: (hop: URL | FormPost) => void;
  readonly subscribe: HarnessBrowser['onReturnToApp'];
} {
  const listeners = new Set<(path: string) => void>();
  return {
    notify: (hop) => {
      const url = hop instanceof URL ? hop : hop.url;
      for (const listener of [...listeners]) {
        listener(`${url.pathname}${url.search}`);
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function createHarnessBrowser(args: {
  readonly network: ServerHttp;
  readonly appOrigin: () => string | null;
  readonly onAuthSuccess?: () => void;
}): HarnessBrowser {
  const fetch = withCookies(args.network);
  const tab = createLiveValue<HarnessBrowserTab | null>(null);
  const address = createLiveValue<string | null>(null);
  let nextId = 1;
  let pendingAuth: PendingAuth | null = null;

  const show = (page: HarnessBrowserPage | null): void => {
    tab.write(page === null ? null : { id: nextId++, page });
    address.write(page?.url ?? null);
  };

  const finishAuth = (result: OpenAuthSessionResult): void => {
    const pending = pendingAuth;
    pendingAuth = null;
    if (pending === null) return;
    if (result.type === 'success') args.onAuthSuccess?.();
    pending.resolve(result);
  };

  const settle = async (
    hop: URL | FormPost
  ): Promise<HarnessBrowserPage | 'signed-in' | 'app' | URL | FormPost> => {
    const url = hop instanceof URL ? hop : hop.url;
    if (pendingAuth !== null && url.href.startsWith(pendingAuth.callbackUrl)) {
      finishAuth({ type: 'success', url: url.href });
      return 'signed-in';
    }
    if (isAppUrl(url, args.appOrigin())) return 'app';
    const response = await fetch(url.href, requestInitFor(hop));
    return await landedOn(hop, response);
  };

  const returns = createAppReturns();

  const load = async (start: URL | FormPost): Promise<void> => {
    let hop = start;
    show({ kind: 'loading', url: (hop instanceof URL ? hop : hop.url).href });
    for (let count = 0; count < MAX_HOPS; count += 1) {
      const next = await settle(hop);
      if (next === 'app' || next === 'signed-in') {
        show(null);
        finishAuth({ type: 'cancel' });
        if (next === 'app' && count > 0) returns.notify(hop);
        return;
      }
      if (next instanceof URL || 'fields' in next) {
        hop = next;
        continue;
      }
      show(next);
      return;
    }
    const last = hop instanceof URL ? hop : hop.url;
    show({ kind: 'error', url: last.href, message: 'Too many redirects' });
  };

  const run = (start: URL | FormPost): void => {
    void load(start).catch((err: unknown) => {
      show({
        kind: 'error',
        url: (start instanceof URL ? start : start.url).href,
        message: err instanceof Error ? err.message : String(err),
      });
    });
  };
  const navigate = (url: string): void => run(new URL(url));

  return {
    tab: tab.read,
    address: address.read,
    fetch,
    navigate,
    post: (action, fields) => run({ url: new URL(action), fields }),
    setAddress: address.write,
    close: () => {
      show(null);
      finishAuth({ type: 'cancel' });
    },
    openAuthSession: (authorizationUrl, callbackUrl) => {
      finishAuth({ type: 'cancel' });
      const { promise, resolve } =
        Promise.withResolvers<OpenAuthSessionResult>();
      pendingAuth = { callbackUrl, resolve };
      navigate(authorizationUrl);
      return promise;
    },
    openExternalUrl: (url) => {
      navigate(url);
      return Promise.resolve();
    },
    onReturnToApp: returns.subscribe,
  };
}
