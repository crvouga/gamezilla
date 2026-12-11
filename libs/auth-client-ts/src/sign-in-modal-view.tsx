import { Handles } from '@libs/test-ids-shared-ts/handles';
import { AuthLinkRequiredError } from '@pkgs/auth-root-client-ts/auth-link-required-error';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { ModalButton, ModalFooter } from '@pkgs/ui-root-client-ts/modal-parts';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch, untrack } from 'solid-js';
import { authFlowErrorMessage } from './auth-flow-messages';
import { SignInIdleBody, SignInIdleFooter } from './sign-in-idle-content';
import { SignInLinkRequiredContent } from './sign-in-link-required';
import type { SignInPhase } from './use-sign-in-modal-lifecycle';

export type SignInModalViewProps = {
  readonly visible: boolean;
  /** Which face shows; `success` shows none (a toast says it instead). */
  readonly phase: SignInPhase;
  /** Why the last attempt failed, shown on the `error` face. */
  readonly error: Error | null;
  /** True while synced sign-in method flags are still loading. */
  readonly methodsLoading?: boolean | undefined;
  /** Enabled sign-in methods, in display order. */
  readonly providers: readonly OauthProviderId[];
  readonly signInUnavailableReason: string | null;
  /** The Close and Cancel buttons. */
  readonly onClose: () => void;
  /** The surface's own dismissal (close button, backdrop, Escape). */
  readonly onDismiss: () => void;
  readonly onSignIn: (provider: OauthProviderId) => void;
  readonly onRetry: () => void;
  /** Prove the existing account so the new method is linked to it. */
  readonly onProveLink: (provider: OauthProviderId, token: string) => void;
  /** Decline a pending link: the new sign-in becomes its own account. */
  readonly onSeparate: (token: string) => void;
  readonly onContinueWithEmail: () => void;
};

const FACES = ['idle', 'loading', 'error'] as const;

function faceCues(
  face: (typeof FACES)[number],
  modal: SignInModalViewProps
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

/**
 * The sign-in dialog, presentational: one surface per phase (choose a
 * method, signing in, failed or connect-your-accounts). `SignInModal` runs
 * the sign-in lifecycle and the email surface around it.
 */
export function SignInModalView(props: SignInModalViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      {FACES.map((face) => (
        <ResponsiveSurface
          visible={props.visible && props.phase === face}
          onClose={props.onDismiss}
          title={t`Sign in`}
          presentation="modal"
          closeDataSet={{ testid: Handles.authModalClose }}
          cues={faceCues(face, props)}
          dataSet={{ phase: face }}
        >
          <SignInPhaseContent
            face={face}
            error={() => props.error}
            onClose={props.onClose}
            onRetry={props.onRetry}
            onProveLink={props.onProveLink}
            onSeparate={props.onSeparate}
            onContinueWithEmail={props.onContinueWithEmail}
            idleBody={
              <SignInIdleBody
                methodsLoading={props.methodsLoading}
                providers={props.providers}
                signInUnavailableReason={props.signInUnavailableReason}
                onContinueWithEmail={props.onContinueWithEmail}
                onPress={props.onSignIn}
              />
            }
            idleFooter={<SignInIdleFooter onClose={props.onClose} />}
          />
        </ResponsiveSurface>
      ))}
    </>
  );
}

function SignInPhaseContent(props: {
  face: (typeof FACES)[number];
  error: () => Error | null;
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
  error: () => Error | null;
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

export function linkRequiredOf(
  error: Error | null
): AuthLinkRequiredError | null {
  return error instanceof AuthLinkRequiredError ? error : null;
}

function SignInErrorContent(props: {
  error: () => Error | null;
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
