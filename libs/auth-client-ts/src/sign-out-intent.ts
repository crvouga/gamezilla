import { type Accessor, createContext, useContext } from 'solid-js';
import type { AuthBridgeRefreshDeps } from './auth-bridge-refresh';

export type SignOutIntent = {
  readonly expect: () => void;
  readonly cancel: () => void;
};

const NO_BRIDGE: SignOutIntent = {
  expect: () => undefined,
  cancel: () => undefined,
};

export const SignOutIntentContext = createContext<SignOutIntent>(NO_BRIDGE);

export function signOutIntentOf(
  deps: Accessor<
    Pick<
      AuthBridgeRefreshDeps,
      | 'signOutIntentRef'
      | 'lastSyncedTokenRef'
      | 'pendingTokenRef'
      | 'signingInTokenRef'
    >
  >
): SignOutIntent {
  return {
    expect: () => {
      const refs = deps();
      refs.signOutIntentRef.current = true;
      refs.lastSyncedTokenRef.current = null;
      refs.pendingTokenRef.current = null;
      refs.signingInTokenRef.current = null;
    },
    cancel: () => {
      deps().signOutIntentRef.current = false;
    },
  };
}

export function useSignOutIntent(): SignOutIntent {
  return useContext(SignOutIntentContext);
}
