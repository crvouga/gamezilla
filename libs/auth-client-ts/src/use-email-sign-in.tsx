import type { I18n } from '@lingui/core';
import type { AuthClientPort } from '@pkgs/auth-root-shared-ts/auth-client-port';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import {
  type UseMutationButtonResult,
  useMutationButton,
} from '@pkgs/ui-root-client-ts/use-mutation-button';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import { useAuthClientPort } from './auth-client-provider';
import { authFlowErrorMessage } from './auth-flow-messages';

export type EmailSignInStep = 'address' | 'link';

export type EmailSignInParams = {
  visible: Accessor<boolean>;
  start: (runner: () => Promise<void>) => Promise<void>;
  pendingLink: Accessor<string | null>;
};

type LinguiI18n = Accessor<I18n>;

type EmailLinkRequest = {
  readonly port: AuthClientPort;
  readonly i18n: LinguiI18n;
  readonly address: string;
  readonly pendingLink: string | null;
};

function addressLooksValid(address: string): boolean {
  return /^\S+@\S+$/.test(address.trim());
}

async function requestEmailLinkWithMessage(
  request: EmailLinkRequest
): Promise<void> {
  const options =
    request.pendingLink === null ? {} : { pendingLink: request.pendingLink };
  try {
    await request.port.requestEmailLink(request.address, options);
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    throw new Error(authFlowErrorMessage(request.i18n(), err));
  }
}

export function useEmailSignIn(params: EmailSignInParams) {
  const { i18n, t } = useLingui();
  const port = useAuthClientPort();
  const [step, setStep] = createSignal<EmailSignInStep>('address');
  const [address, setAddress] = createSignal('');
  const [link, setLink] = createSignal('');
  const request: UseMutationButtonResult = useMutationButton({
    get labels() {
      return {
        idle: t`Email me a link`,
        loading: t`Sending…`,
        error: request.error()?.message ?? t`Couldn't send the link`,
      };
    },
    get disabled() {
      return !addressLooksValid(address());
    },
    operation: () =>
      requestEmailLinkWithMessage({
        port,
        i18n,
        address: address().trim(),
        pendingLink: params.pendingLink(),
      }),
    onSuccess: () => setStep('link'),
  });
  const changeAddress = () => {
    setLink('');
    request.reset();
    setStep('address');
  };
  createEffect(
    () => params.visible(),
    (visible) => {
      if (!visible) return;
      setAddress('');
      changeAddress();
    }
  );
  const signIn = () => {
    const pasted = link().trim();
    if (pasted.length === 0) return;
    setLink('');
    void params.start(() => port.signInWithEmailLink(pasted));
  };
  return {
    step,
    address,
    setAddress,
    link,
    setLink,
    request,
    linkPresent: () => link().trim().length > 0,
    changeAddress,
    signIn,
  };
}

export type EmailSignInForm = ReturnType<typeof useEmailSignIn>;
