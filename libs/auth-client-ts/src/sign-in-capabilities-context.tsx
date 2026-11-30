import type { JSX } from '@solidjs/web';
import { createContext, useContext } from 'solid-js';

export type SignInCapabilities = {
  readonly google: boolean;
  readonly apple: boolean;
  readonly email: boolean;
  readonly ready: boolean;
};

const DEFAULT_SIGN_IN_CAPABILITIES: SignInCapabilities = {
  google: false,
  apple: false,
  email: false,
  ready: true,
};

const Ctx = createContext<SignInCapabilities>(DEFAULT_SIGN_IN_CAPABILITIES);

/**
 * Optional integrations for the sign-in modal. Defaults to all off until a
 * parent provides values (providers from synced `client_config`, `email`
 * from the device's own environment).
 */
export function SignInCapabilitiesProvider(props: {
  readonly value: SignInCapabilities;
  readonly children: JSX.Element;
}): JSX.Element {
  const value: SignInCapabilities = {
    get google() {
      return props.value.google;
    },
    get apple() {
      return props.value.apple;
    },
    get email() {
      return props.value.email;
    },
    get ready() {
      return props.value.ready;
    },
  };
  return <Ctx value={value}>{props.children}</Ctx>;
}

export function useSignInCapabilities(): SignInCapabilities {
  return useContext(Ctx);
}
