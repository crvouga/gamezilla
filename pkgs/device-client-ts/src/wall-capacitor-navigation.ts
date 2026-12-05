// @io-wall-ok platform
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Share } from '@capacitor/share';
import type {
  OpenAuthSession,
  OpenAuthSessionResult,
} from '@pkgs/auth-root-shared-ts/open-auth-session';

type LinkPolicy = {
  readonly callbackUrl: string;
  readonly route: (href: string) => string | null;
};

async function openExternalUrl(href: string) {
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password)
    throw new Error('External navigation requires an HTTPS URL');
  await Browser.open({ url: url.href });
}

function presentRoute(path: string) {
  if (location.pathname + location.search + location.hash !== path) {
    history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

export async function capacitorNavigation(policy: LinkPolicy) {
  let pending: ((result: OpenAuthSessionResult) => void) | undefined;
  let received = false;
  const finish = (result: OpenAuthSessionResult) => {
    const resolve = pending;
    pending = undefined;
    resolve?.(result);
  };
  const onLink = ({ url }: { url: string }) => {
    const route = policy.route(url);
    if (route === null) return;
    received = true;
    const parsed = new URL(url);
    if (pending && parsed.origin + parsed.pathname === policy.callbackUrl) {
      finish({ type: 'success', url });
      void Browser.close().catch(() => undefined);
    } else presentRoute(route);
  };
  await Promise.all([
    App.addListener('appUrlOpen', onLink),
    Browser.addListener('browserFinished', () => finish({ type: 'cancel' })),
  ]);
  const launch = await App.getLaunchUrl();
  if (launch && !received) onLink(launch);
  const openAuthSession: OpenAuthSession = (url, callback) => {
    if (callback !== policy.callbackUrl)
      throw new Error('Unexpected authentication callback');
    if (pending) return Promise.resolve({ type: 'locked' });
    return new Promise((resolve, reject) => {
      pending = resolve;
      void openExternalUrl(url).catch((error) => {
        if (pending === resolve) {
          pending = undefined;
          reject(error);
        }
      });
    });
  };
  return {
    callbackUrl: policy.callbackUrl,
    openAuthSession,
    openExternalUrl,
    async shareLink(path: string) {
      const url = new URL(path, policy.callbackUrl).href;
      if (policy.route(url) === null) throw new Error('Invalid shared route');
      try {
        await Share.share({ url });
      } catch (error) {
        if (
          !(
            error instanceof Error &&
            /^(?:Share canceled|Share canceled\.)$/.test(error.message)
          )
        )
          throw error;
      }
    },
  };
}
