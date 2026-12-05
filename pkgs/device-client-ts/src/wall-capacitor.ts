import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { type ConnectionStatus, Network } from '@capacitor/network';
import {
  createInMemoryNetworkStatePort,
  networkStateNone,
} from '@pkgs/device-shared-ts/network-state';
import { readWebNetworkState } from '@pkgs/device-shared-ts/web-network-state';
import { createControllableLifecycle } from '@pkgs/sync-engine-shared-ts/app-lifecycle';

export async function capacitorDevice() {
  if (!Capacitor.isNativePlatform())
    throw new Error('A native runtime is required');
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
