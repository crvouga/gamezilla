// @io-wall-ok platform storage network
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { Network, type ConnectionStatus } from '@capacitor/network';
import type { PlatformPorts } from '@libs/app-root-client-ts/wall-client-env';
import type { OpenAuthSessionResult } from '@libs/app-root-client-ts/wall-open-auth-session';
import { webOrigin } from '@libs/product-identity-shared-ts/brand-hosts';
import { readWebNetworkState } from '@pkgs/device-shared-ts/web-network-state';
import { wrapSecureStorage } from '@pkgs/secure-storage-root-shared-ts/contract';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';
import { localLink } from './mobile-links';

function missingItem(error: unknown): boolean {
  return error instanceof Error && error.message === 'Item with given key does not exist';
}

function nativeStorage() {
  return createSecureStorageStore(wrapSecureStorage({
    async getItem(key) {
      try { return (await SecureStoragePlugin.get({ key })).value; }
      catch (error) { if (missingItem(error)) return null; throw error; }
    },
    async setItem(key, value) { await SecureStoragePlugin.set({ key, value }); },
    async deleteItem(key) {
      try { await SecureStoragePlugin.remove({ key }); }
      catch (error) { if (!missingItem(error)) throw error; }
    },
  }));
}

async function openBrowser(href: string) {
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('External navigation requires an HTTPS URL');
  }
  await Browser.open({ url: url.href });
}

export async function createPlatformPorts(): Promise<PlatformPorts> {
  if (!Capacitor.isNativePlatform()) throw new Error('A native runtime is required');
  const origin = webOrigin();
  const callbackUrl = origin + '/sso-callback';
  const status = createControllableLifecycle();
  const networkListeners = new Set<Parameters<PlatformPorts['network']['subscribe']>[0]>();
  let current = readWebNetworkState(navigator);
  let networkRevision = 0;
  let appRevision = 0;
  const updateNetwork = (next: ConnectionStatus) => {
    networkRevision++;
    current = readWebNetworkState({ onLine: next.connected, connection: { type: next.connectionType } });
    status.setOnline(next.connected);
    for (const notify of networkListeners) notify(current);
  };
  let pending: ((result: OpenAuthSessionResult) => void) | undefined;
  const finish = (result: OpenAuthSessionResult) => {
    const resolve = pending;
    pending = undefined;
    resolve?.(result);
  };
  let receivedLink = false;
  const onLink = ({ url }: { url: string }) => {
    const route = localLink(url, origin);
    if (route === null) return;
    receivedLink = true;
    if (new URL(url).pathname === '/sso-callback' && pending) {
      finish({ type: 'success', url });
      void Browser.close().catch(() => undefined);
      return;
    }
    if (location.pathname + location.search + location.hash !== route) {
      history.pushState(null, '', route);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };
  await Promise.all([
    Network.addListener('networkStatusChange', updateNetwork),
    App.addListener('appStateChange', ({ isActive }) => {
      appRevision++;
      status.setForeground(isActive);
    }),
    App.addListener('appUrlOpen', onLink),
    Browser.addListener('browserFinished', () => finish({ type: 'cancel' })),
  ]);
  await Promise.all([
    Network.getStatus().then((next) => { if (!networkRevision) updateNetwork(next); }),
    App.getState().then(({ isActive }) => { if (!appRevision) status.setForeground(isActive); }),
    App.getLaunchUrl().then((link) => { if (link && !receivedLink) onLink(link); }),
  ]);
  return {
    secureStorage: nativeStorage(),
    haptics: {
      selection: () => { void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined); },
      success: () => { void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined); },
      error: () => { void Haptics.notification({ type: NotificationType.Error }).catch(() => undefined); },
    },
    lifecycle: status.lifecycle,
    network: {
      getState: async () => current,
      subscribe(listener) {
        networkListeners.add(listener);
        listener(current);
        return () => networkListeners.delete(listener);
      },
    },
    hostedBillingAvailable: false,
    async shareLink(path) {
      const target = new URL(path, origin);
      if (localLink(target.href, origin) === null) throw new Error('Invalid shared route');
      await Share.share({ url: target.href });
    },
    callbackUrl,
    openExternalUrl: openBrowser,
    openAuthSession(launchUrl, callback) {
      if (callback !== callbackUrl) throw new Error('Unexpected authentication callback');
      if (pending) return Promise.resolve({ type: 'locked' });
      return new Promise((resolve, reject) => {
        pending = resolve;
        void openBrowser(launchUrl).catch(error => {
          if (pending === resolve) { pending = undefined; reject(error); }
        });
      });
    },
  };
}
