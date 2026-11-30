/**
 * The person is signing out from this device. {@link AuthBridge} then knows
 * the sign-out that follows was asked for here, and says nothing about it.
 * Without a bridge (isolated screen tests) both calls do nothing.
 */

import { type Accessor, createContext, useContext } from 'solid-js';
import type { AuthBridgeRefreshDeps } from './auth-bridge-refresh';

export type SignOutIntent = {
  /** Call just before asking the provider to sign out. */
  readonly expect: () => void;
  /** Call when that sign-out failed, so a later one is news again. */
  readonly cancel: () => void;
};

const NO_BRIDGE: SignOutIntent = {
  expect: () => undefined,
  cancel: () => undefined,
};

export const SignOutIntentContext = createContext<SignOutIntent>(NO_BRIDGE);

/** The intent backed by the bridge's own flag. */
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
