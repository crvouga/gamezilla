export type NetworkStateType =
  | 'NONE'
  | 'UNKNOWN'
  | 'CELLULAR'
  | 'WIFI'
  | 'BLUETOOTH'
  | 'ETHERNET'
  | 'WIMAX'
  | 'VPN'
  | 'OTHER';

export const NetworkStateType = {
  NONE: 'NONE',
  UNKNOWN: 'UNKNOWN',
  CELLULAR: 'CELLULAR',
  WIFI: 'WIFI',
  BLUETOOTH: 'BLUETOOTH',
  ETHERNET: 'ETHERNET',
  WIMAX: 'WIMAX',
  VPN: 'VPN',
  OTHER: 'OTHER',
} as const satisfies Record<NetworkStateType, NetworkStateType>;

export type NetworkState = {
  readonly type: NetworkStateType | undefined;
  readonly isConnected: boolean | undefined;
  readonly isInternetReachable: boolean | null | undefined;
};

export type NetworkStatePort = {
  readonly getState: () => Promise<NetworkState>;
  readonly subscribe: (listener: (state: NetworkState) => void) => () => void;
};

export function networkStateWifi(): NetworkState {
  return { type: 'WIFI', isConnected: true, isInternetReachable: true };
}

export function networkStateNone(): NetworkState {
  return { type: 'NONE', isConnected: false, isInternetReachable: false };
}

export type InMemoryNetworkStatePort = NetworkStatePort & {
  readonly setState: (next: NetworkState) => void;
  readonly emit: (next: NetworkState) => void;
};

export function createInMemoryNetworkStatePort(
  initial: NetworkState = networkStateWifi()
): InMemoryNetworkStatePort {
  let state = initial;
  const listeners = new Set<(s: NetworkState) => void>();
  return {
    getState: () => Promise.resolve(state),
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    setState(next) {
      state = next;
    },
    emit(next) {
      state = next;
      for (const listener of [...listeners]) listener(state);
    },
  };
}
