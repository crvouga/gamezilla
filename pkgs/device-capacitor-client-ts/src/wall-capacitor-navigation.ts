import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Share } from '@capacitor/share';
import type {
  OpenAuthSession,
  OpenAuthSessionResult,
} from '@pkgs/auth-root-shared-ts/open-auth-session';

export type LinkPolicy = {
  readonly callbackUrl: string;
  readonly route: (href: string) => string | null;
};

async function openExternalUrl(href: string): Promise<void> {
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('External navigation requires an HTTPS URL');
  }
  await Browser.open({ url: url.href });
}

function presentRoute(path: string): void {
  if (location.pathname + location.search + location.hash !== path) {
    history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
}

function handleBackButton(canGoBack: boolean): void {
  const openOverlay = document.querySelector(
    '[role="dialog"], [role="alertdialog"], [data-modal-open="true"]'
  );
  if (openOverlay !== null) {
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      })
    );
    return;
  }
  if (canGoBack || (location.pathname !== '/' && history.length > 1)) {
    history.back();
    return;
  }
  void App.minimizeApp().catch(() => undefined);
}

function createShareLink(policy: LinkPolicy) {
  return async (path: string): Promise<void> => {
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
      ) {
        throw error;
      }
    }
  };
}

function createAuthSessionOpener(
  policy: LinkPolicy,
  state: { pending: ((result: OpenAuthSessionResult) => void) | undefined }
): OpenAuthSession {
  return (url, callback) => {
    if (callback !== policy.callbackUrl) {
      throw new Error('Unexpected authentication callback');
    }
    if (state.pending) return Promise.resolve({ type: 'locked' });
    return new Promise((resolve, reject) => {
      state.pending = resolve;
      void openExternalUrl(url).catch((error: unknown) => {
        if (state.pending === resolve) {
          state.pending = undefined;
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      });
    });
  };
}

export async function capacitorNavigation(policy: LinkPolicy) {
  const state: {
    pending: ((result: OpenAuthSessionResult) => void) | undefined;
    received: boolean;
  } = { pending: undefined, received: false };
  const finish = (result: OpenAuthSessionResult) => {
    const resolve = state.pending;
    state.pending = undefined;
    resolve?.(result);
  };
  const onLink = ({ url }: { url: string }) => {
    const route = policy.route(url);
    if (route === null) return;
    state.received = true;
    const parsed = new URL(url);
    if (
      state.pending &&
      parsed.origin + parsed.pathname === policy.callbackUrl
    ) {
      finish({ type: 'success', url });
      void Browser.close().catch(() => undefined);
    } else {
      presentRoute(route);
    }
  };
  await Promise.all([
    App.addListener('appUrlOpen', onLink),
    App.addListener('backButton', ({ canGoBack }) =>
      handleBackButton(canGoBack)
    ),
    Browser.addListener('browserFinished', () => finish({ type: 'cancel' })),
  ]);
  const launch = await App.getLaunchUrl();
  if (launch && !state.received) onLink(launch);
  return {
    callbackUrl: policy.callbackUrl,
    openAuthSession: createAuthSessionOpener(policy, state),
    openExternalUrl,
    shareLink: createShareLink(policy),
  };
}
