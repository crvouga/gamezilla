import { App } from '@capacitor/app';
import {
  Capacitor,
  registerPlugin,
  SystemBars,
  SystemBarsStyle,
} from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { type ConnectionStatus, Network } from '@capacitor/network';
import {
  createInMemoryNetworkStatePort,
  networkStateNone,
} from '@pkgs/device-shared-ts/network-state';
import { readWebNetworkState } from '@pkgs/device-shared-ts/web-network-state';
import { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import { DOCUMENT_THEME_ATTRIBUTE } from '@pkgs/ui-root-shared-ts/document-palette';
import { createCapacitorStoreBilling } from './wall-capacitor-billing';
import {
  capacitorNavigation,
  type LinkPolicy,
} from './wall-capacitor-navigation';
import { createCapacitorSqlClientFactory } from './wall-capacitor-sqlite';
import { nativeStorage } from './wall-capacitor-storage';

type SystemChromePlugin = {
  setBackgroundColor(options: { readonly color: string }): Promise<void>;
};

const SystemChrome = registerPlugin<SystemChromePlugin>('SystemChrome');

function syncSystemBarsWithTheme(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isAndroid = Capacitor.getPlatform() === 'android';
  const apply = () => {
    const scheme =
      root.getAttribute(DOCUMENT_THEME_ATTRIBUTE) === 'light'
        ? 'light'
        : 'dark';
    const style =
      scheme === 'light' ? SystemBarsStyle.Light : SystemBarsStyle.Dark;
    void SystemBars.setStyle({ style })
      .then(() =>
        isAndroid
          ? SystemChrome.setBackgroundColor({
              color: COLOR_PALETTES[scheme].background,
            })
          : undefined
      )
      .catch(() => undefined);
  };
  apply();
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(apply).observe(root, {
      attributes: true,
      attributeFilter: [DOCUMENT_THEME_ATTRIBUTE],
    });
  }
}

async function createCapacitorDevice() {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('A native runtime is required');
  }
  syncSystemBarsWithTheme();
  const status = createControllableLifecycle();
  const network = createInMemoryNetworkStatePort(networkStateNone());
  let receivedNetwork = false;
  let receivedForeground = false;
  const setNetwork = (value: ConnectionStatus) => {
    receivedNetwork = true;
    network.emit(
      readWebNetworkState({
        onLine: value.connected,
        connection: { type: value.connectionType },
      })
    );
    status.setOnline(value.connected);
  };
  await Promise.all([
    Network.addListener('networkStatusChange', setNetwork),
    App.addListener('appStateChange', ({ isActive }) => {
      receivedForeground = true;
      status.setForeground(isActive);
    }),
  ]);
  await Promise.all([
    Network.getStatus().then((value) => {
      if (!receivedNetwork) setNetwork(value);
    }),
    App.getState().then((value) => {
      if (!receivedForeground) status.setForeground(value.isActive);
    }),
  ]);
  return {
    lifecycle: status.lifecycle,
    network,
    haptics: {
      selection: () => {
        void Haptics.impact({ style: ImpactStyle.Light }).catch(
          () => undefined
        );
      },
      success: () => {
        void Haptics.notification({ type: NotificationType.Success }).catch(
          () => undefined
        );
      },
      error: () => {
        void Haptics.notification({ type: NotificationType.Error }).catch(
          () => undefined
        );
      },
    },
  };
}

export async function createCapacitorPlatform(policy: LinkPolicy) {
  const [device, navigation] = await Promise.all([
    createCapacitorDevice(),
    capacitorNavigation(policy),
  ]);
  const storeBilling = createCapacitorStoreBilling();
  const createSqlClient = createCapacitorSqlClientFactory();
  return {
    ...device,
    ...navigation,
    secureStorage: nativeStorage(),
    ...(storeBilling !== undefined ? { storeBilling } : {}),
    ...(createSqlClient !== undefined ? { createSqlClient } : {}),
  };
}
