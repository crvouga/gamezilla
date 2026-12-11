import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { SignInOptions } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { useToast } from '@pkgs/ui-root-client-ts/toaster';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createSignal,
  Show,
  untrack,
} from 'solid-js';
import { EmailSignInSurface } from './email-sign-in-surface';
import { useSignInCapabilities } from './sign-in-capabilities-context';
import { linkRequiredOf, SignInModalView } from './sign-in-modal-view';
import type { SignInPhase } from './use-sign-in-modal-lifecycle';
import {
  type UseSignInModalLifecycleResult,
  useSignInModalLifecycle,
} from './use-sign-in-modal-lifecycle';

export type SignInModalProps = {
  visible: boolean;
  onClose: () => void;
  /** True when resuming a sign-in that began before an OAuth redirect. */
  resumePending: boolean;
  /** True while synced sign-in method flags are still loading. */
  methodsLoading?: boolean | undefined;
  /** Enabled sign-in methods, in display order. */
  providers: readonly OauthProviderId[];
  signInUnavailableReason: string | null;
  onSignIn: (
    provider: OauthProviderId,
    options?: SignInOptions
  ) => Promise<void>;
  /** Decline a pending link: the new sign-in becomes its own account. */
  onCreateSeparate: (pendingLinkToken: string) => Promise<void>;
  onError?: ((error: Error) => void) | undefined;
};

function useResetOnClose(args: {
  visible: () => boolean;
  phase: Accessor<SignInPhase>;
  reset: () => void;
}): void {
  const wasVisibleRef = { current: false };
  createEffect(
    () => args.visible(),
    (visible) => {
      if (visible) {
        wasVisibleRef.current = true;
        return;
      }
      if (!wasVisibleRef.current) return;
      if (untrack(args.phase) === 'loading') return;
      args.reset();
    },
    { defer: true }
  );
}

function useEmailSurface(args: {
  visible: () => boolean;
  start: (runner: () => Promise<void>) => Promise<void>;
}) {
  const [open, setOpen] = createSignal<boolean>(() => {
    args.visible();
    return false;
  });
  return {
    visible: () => args.visible() && open(),
    open: () => setOpen(true),
    close: () => setOpen(false),
    start: (runner: () => Promise<void>): Promise<void> => {
      setOpen(false);
      return args.start(runner);
    },
  };
}

type SignInActions = {
  readonly trigger: <A extends unknown[]>(
    runner: (...args: A) => Promise<void>,
    ...args: A
  ) => void;
  readonly dismissModal: () => void;
  readonly surfaceClose: () => void;
};

function useSignInActions(
  props: SignInModalProps,
  lifecycle: UseSignInModalLifecycleResult
): SignInActions {
  const anyMethod = () => props.providers.length > 0;
  const trigger = <A extends unknown[]>(
    runner: (...args: A) => Promise<void>,
    ...args: A
  ): void => {
    if (!anyMethod() || lifecycle.phase() === 'loading') return;
    void lifecycle.start(() => runner(...args));
  };

  const dismissModal = () => {
    lifecycle.dismiss();
    props.onClose();
  };

  const surfaceClose = () => {
    if (lifecycle.phase() === 'loading' && !props.resumePending) return;
    dismissModal();
  };

  return { trigger, dismissModal, surfaceClose };
}

function useSignedInToast(args: {
  phase: Accessor<SignInPhase>;
  finish: () => void;
}): void {
  const { t } = useLingui();
  const toast = useToast();
  const message = (
    <Text variant="inherit" testId={Handles.authSignInOutcome}>
      {t`Signed in`}
    </Text>
  );
  let told = false;
  createEffect(args.phase, (phase) => {
    if (phase === 'loading') told = false;
    if (phase !== 'success' || told) return;
    told = true;
    untrack(() => {
      toast.success(message, { dataSet: { testid: Handles.authSignedInDone } });
      args.finish();
    });
  });
}

export function SignInModal(props: SignInModalProps): JSX.Element {
  const capabilities = useSignInCapabilities();
  const lifecycle = useSignInModalLifecycle({
    resumePending: () => props.resumePending,
    onError: (error) => props.onError?.(error),
  });
  useResetOnClose({
    visible: () => props.visible,
    phase: lifecycle.phase,
    reset: lifecycle.reset,
  });
  const email = useEmailSurface({
    visible: () => props.visible,
    start: lifecycle.start,
  });
  const actions = useSignInActions(props, lifecycle);
  useSignedInToast({ phase: lifecycle.phase, finish: actions.dismissModal });

  return (
    <>
      <SignInModalView
        visible={props.visible}
        phase={lifecycle.phase()}
        error={lifecycle.error()}
        methodsLoading={props.methodsLoading}
        providers={props.providers}
        signInUnavailableReason={props.signInUnavailableReason}
        onClose={props.onClose}
        onDismiss={actions.surfaceClose}
        onSignIn={(provider) => {
          actions.trigger(props.onSignIn, provider);
        }}
        onRetry={lifecycle.reset}
        onProveLink={(provider, token) => {
          actions.trigger(props.onSignIn, provider, { pendingLink: token });
        }}
        onSeparate={(token) => {
          actions.trigger(props.onCreateSeparate, token);
        }}
        onContinueWithEmail={email.open}
      />
      <Show when={capabilities.email}>
        <EmailSignInSurface
          visible={email.visible()}
          onClose={email.close}
          start={email.start}
          pendingLink={linkRequiredOf(lifecycle.error())?.token ?? null}
        />
      </Show>
    </>
  );
}
