import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useMutationButton } from '@pkgs/ui-root-client-ts/use-mutation-button';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import { useAuthClientPort } from './auth-client-provider';
import { authFlowErrorMessage } from './auth-flow-messages';

export type EmailSignInStep = 'address' | 'link';

export type EmailSignInParams = {
  visible: Accessor<boolean>;
  start: (runner: () => Promise<void>) => Promise<void>;
  pendingLink: Accessor<string | null>;
};

export function useEmailSignIn(params: EmailSignInParams) {
  const { i18n, t } = useLingui();
  const port = useAuthClientPort();
  const [step, setStep] = createSignal<EmailSignInStep>('address');
  const [address, setAddress] = createSignal('');
  const [link, setLink] = createSignal('');
  const addressValid = () => /^\S+@\S+$/.test(address().trim());
  const request = useMutationButton({
    get labels() {
      return {
        idle: t`Email me a link`,
        loading: t`Sending…`,
        success: t`Sent`,
        error: t`Try again`,
      };
    },
    get disabled() {
      return !addressValid();
    },
    successHoldMs: 0,
    operation: async () => {
      const pendingLink = params.pendingLink();
      try {
        await port.requestEmailLink(
          address().trim(),
          pendingLink === null ? {} : { pendingLink }
        );
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error));
        throw new Error(authFlowErrorMessage(i18n(), err));
      }
    },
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
