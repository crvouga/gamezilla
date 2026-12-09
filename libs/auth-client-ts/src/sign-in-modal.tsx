import { Handles } from '@libs/test-ids-shared-ts/handles';
import { AuthLinkRequiredError } from '@pkgs/auth-root-client-ts/auth-link-required-error';
import type { SignInOptions } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { ModalButton, ModalFooter } from '@pkgs/ui-root-client-ts/modal-parts';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { useToast } from '@pkgs/ui-root-client-ts/toaster';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createEffect,
  createSignal,
  Match,
  Show,
  Switch,
  untrack,
} from 'solid-js';
import { authFlowErrorMessage } from './auth-flow-messages';
import { EmailSignInSurface } from './email-sign-in-surface';
import { useSignInCapabilities } from './sign-in-capabilities-context';
import { SignInIdleBody, SignInIdleFooter } from './sign-in-idle-content';
import { SignInLinkRequiredContent } from './sign-in-link-required';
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

type EmailSurface = ReturnType<typeof useEmailSurface>;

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
      <SignInPhaseSurfaces
        modal={props}
        lifecycle={lifecycle}
        email={email}
        actions={actions}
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

const FACES = ['idle', 'loading', 'error'] as const;

function faceCues(
  face: (typeof FACES)[number],
  modal: SignInModalProps
): {
  readonly open: 'modal-open' | undefined;
  readonly close: 'modal-close' | undefined;
} {
  return {
    get open() {
      return face === 'idle' ? 'modal-open' : undefined;
    },
    get close() {
      return untrack(() => modal.visible) ? undefined : 'modal-close';
    },
  };
}

function SignInPhaseSurfaces(props: {
  modal: SignInModalProps;
  lifecycle: UseSignInModalLifecycleResult;
  email: EmailSurface;
  actions: SignInActions;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      {FACES.map((face) => (
        <ResponsiveSurface
          visible={props.modal.visible && props.lifecycle.phase() === face}
          onClose={props.actions.surfaceClose}
          title={t`Sign in`}
          presentation="modal"
          closeDataSet={{ testid: Handles.authModalClose }}
          cues={faceCues(face, props.modal)}
          dataSet={{ phase: face }}
        >
          <SignInPhaseContent
            face={face}
            error={props.lifecycle.error}
            onClose={props.modal.onClose}
            onRetry={props.lifecycle.reset}
            onProveLink={(provider, token) => {
              props.actions.trigger(props.modal.onSignIn, provider, {
                pendingLink: token,
              });
            }}
            onSeparate={(token) => {
              props.actions.trigger(props.modal.onCreateSeparate, token);
            }}
            onContinueWithEmail={props.email.open}
            idleBody={
              <SignInIdleBody
                methodsLoading={props.modal.methodsLoading}
                providers={props.modal.providers}
                signInUnavailableReason={props.modal.signInUnavailableReason}
                onContinueWithEmail={props.email.open}
                onPress={(provider) => {
                  props.actions.trigger(props.modal.onSignIn, provider);
                }}
              />
            }
            idleFooter={<SignInIdleFooter onClose={props.modal.onClose} />}
          />
        </ResponsiveSurface>
      ))}
    </>
  );
}

function SignInPhaseContent(props: {
  face: (typeof FACES)[number];
  error: Accessor<Error | null>;
  onClose: () => void;
  onRetry: () => void;
  onProveLink: (provider: OauthProviderId, token: string) => void;
  onSeparate: (token: string) => void;
  onContinueWithEmail: () => void;
  idleBody: JSX.Element;
  idleFooter: JSX.Element;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.face === 'idle'}>
        {props.idleBody}
        <ModalFooter>{props.idleFooter}</ModalFooter>
      </Match>
      <Match when={props.face === 'loading'}>
        <SignInLoadingContent />
      </Match>
      <Match when={props.face === 'error'}>
        <SignInFailureContent
          error={props.error}
          onClose={props.onClose}
          onRetry={props.onRetry}
          onProveLink={props.onProveLink}
          onSeparate={props.onSeparate}
          onContinueWithEmail={props.onContinueWithEmail}
        />
      </Match>
    </Switch>
  );
}

function SignInLoadingContent(): JSX.Element {
  const { t } = useLingui();
  return (
    <StateArea>
      <LoadingState caption={t`Signing in…`} />
    </StateArea>
  );
}

function SignInFailureContent(props: {
  error: Accessor<Error | null>;
  onClose: () => void;
  onRetry: () => void;
  onProveLink: (provider: OauthProviderId, token: string) => void;
  onSeparate: (token: string) => void;
  onContinueWithEmail: () => void;
}): JSX.Element {
  return (
    <Show
      when={linkRequiredOf(props.error())}
      fallback={
        <SignInErrorContent
          error={props.error}
          onClose={props.onClose}
          onRetry={props.onRetry}
        />
      }
    >
      {(link) => (
        <SignInLinkRequiredContent
          link={link()}
          onProve={(provider) => props.onProveLink(provider, link().token)}
          onSeparate={() => props.onSeparate(link().token)}
          onClose={props.onClose}
          onContinueWithEmail={props.onContinueWithEmail}
        />
      )}
    </Show>
  );
}

function linkRequiredOf(error: Error | null): AuthLinkRequiredError | null {
  return error instanceof AuthLinkRequiredError ? error : null;
}

function SignInErrorContent(props: {
  error: Accessor<Error | null>;
  onClose: () => void;
  onRetry: () => void;
}): JSX.Element {
  const { i18n, t } = useLingui();
  const message = (): string | null => {
    const error = props.error();
    return error === null ? null : authFlowErrorMessage(i18n(), error);
  };
  return (
    <StackVertical testId={Handles.authSignInFailed}>
      <StateArea outcome>
        <ErrorState
          title={t`Sign-in failed`}
          body={message() ?? t`Sign-in was cancelled or didn't finish.`}
          retry={{ label: t`Try again`, onClick: props.onRetry }}
        />
      </StateArea>
      <ModalFooter>
        <ModalButton
          label={t`Close`}
          variant="cancel"
          onClick={props.onClose}
        />
      </ModalFooter>
    </StackVertical>
  );
}

function StateArea(props: {
  children: JSX.Element;
  outcome?: boolean;
}): JSX.Element {
  return (
    <StackVertical
      justify="center"
      minHeight="state"
      testId={props.outcome ? Handles.authSignInOutcome : undefined}
    >
      {props.children}
    </StackVertical>
  );
}
