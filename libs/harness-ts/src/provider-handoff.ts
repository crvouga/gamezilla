import type { BrowserNavigation } from './browser-navigation';
import type { ProductHttp } from './ports';

const MAX_HANDOFF_HOPS = 4;

type HandoffOrigins = {
  readonly googleOrigin: string;
  readonly appOrigin: string;
};

function parsedUrl(href: string): URL | null {
  return URL.canParse(href) ? new URL(href) : null;
}

function isGoogleCallback(url: URL, appOrigin: string): boolean {
  return (
    url.searchParams.get('redirect_uri') ===
      `${appOrigin}/api/auth/callback/google` &&
    url.searchParams.get('response_type') === 'code' &&
    (url.searchParams.get('state') ?? '').length > 0
  );
}

function walkGoogleHandoff(start: URL, origins: HandoffOrigins): boolean {
  let url: URL | null = start;
  for (let hop = 0; hop < MAX_HANDOFF_HOPS && url !== null; hop += 1) {
    if (url.origin !== origins.googleOrigin || url.username || url.password)
      return false;
    if (url.searchParams.has('redirect_uri'))
      return isGoogleCallback(url, origins.appOrigin);
    const next = url.searchParams.get('continue');
    if (next === null) return false;
    url = parsedUrl(next);
  }
  return false;
}

export async function atConfiguredGoogleHandoff(
  browser: BrowserNavigation | undefined,
  http: ProductHttp
): Promise<boolean> {
  if (browser === undefined || http.kind !== 'stack') return false;
  const start = parsedUrl(await browser.currentUrl());
  const googleOrigin = parsedUrl(http.idpOrigins.google)?.origin;
  const appOrigin = parsedUrl(http.origin)?.origin;
  if (start === null || googleOrigin === undefined || appOrigin === undefined)
    return false;
  return walkGoogleHandoff(start, { googleOrigin, appOrigin });
}
