import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type { AuthSessionState } from '@pkgs/auth-root-shared-ts/auth-session-state';
import { defineContext } from '@pkgs/solid-context-client-ts/define-context';
import { createSubscriptionSignal } from '@pkgs/solid-context-client-ts/subscription-signal';
import type { JSX } from '@solidjs/web';
import { type ParentProps, untrack } from 'solid-js';

const AuthClientPortContext = defineContext<AuthClientPort>('AuthClientPort');

export function AuthClientProvider(
  props: ParentProps<{ readonly port: AuthClientPort }>
): JSX.Element {
  const staticPort = untrack(() => props.port);
  return (
    <AuthClientPortContext.Provider value={staticPort}>
      {props.children}
    </AuthClientPortContext.Provider>
  );
}

export function useAuthClientPort(): AuthClientPort {
  return AuthClientPortContext.use();
}

export function useAuth(): AuthSessionState {
  const snapshot = createSubscriptionSignal(useAuthClientPort().session);
  return {
    get isHydrated() {
      return snapshot().isHydrated;
    },
    get session() {
      return snapshot().session;
    },
    get error() {
      return snapshot().error;
    },
  };
}
