import {
  HOSTED_SIGN_IN_UNAVAILABLE_REASON,
  NO_SIGN_IN_METHODS_REASON,
} from '@libs/auth-shared-ts/auth-errors';
import type { SignInOptions } from '@pkgs/auth-root-shared-ts/auth-client-port';
import type { OauthProviderId } from '@pkgs/auth-root-shared-ts/sign-in-method';
import { useLogger } from '@pkgs/logger-client-ts/solid';
import { AbsentWhilePending } from '@pkgs/ui-root-client-ts/absent-while-pending';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  type Component,
  createComponent,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  Show,
  useContext,
} from 'solid-js';
import { useConfigService } from './config-service-context';
import { useSignInCapabilities } from './sign-in-capabilities-context';
import type { SignInModalProps } from './sign-in-modal';
import { useSignInPending } from './sign-in-pending';
import type { SignOutConfirmationModalProps } from './sign-out-confirmation-modal';
import { useSignIn } from './use-sign-in';
import { useSignOut } from './use-sign-out';

export type AuthModals = {
  signInModalOpen: Accessor<boolean>;
  openSignInModal: () => void;
  closeSignInModal: () => void;
  signOutConfirmOpen: Accessor<boolean>;
  openSignOutConfirm: () => void;
  closeSignOutConfirm: () => void;
};

const Ctx = createContext<AuthModals>();

function SignInModalSlot(props: {
  readonly signInModal: Component<SignInModalProps>;
  readonly connection: ReturnType<typeof useSignInModalConnection>;
}): JSX.Element {
  return (
    <Show
      when={props.connection.visible()}
      fallback={<AbsentWhilePending reason="floating" />}
    >
      {createComponent(props.signInModal, {
        get visible() {
          return props.connection.visible();
        },
        onClose: props.connection.onClose,
        get resumePending() {
          return props.connection.resumePending();
        },
        get methodsLoading() {
          return props.connection.methodsLoading();
        },
        get providers() {
          return props.connection.providers();
        },
        get signInUnavailableReason() {
          return props.connection.signInUnavailableReason();
        },
        onSignIn: props.connection.onSignIn,
        onCreateSeparate: props.connection.onCreateSeparate,
        onError: props.connection.onError,
      })}
    </Show>
  );
}

export function AuthModalsProviderCore(props: {
  readonly signInModal: Component<SignInModalProps>;
  readonly signOutModal: Component<SignOutConfirmationModalProps>;
  readonly children: JSX.Element;
}): JSX.Element {
  const [signInModalOpen, setSignInModalOpen] = createSignal(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = createSignal(false);
  const signOut = useSignOut();

  const openSignInModal = () => setSignInModalOpen(true);
  const closeSignInModal = () => setSignInModalOpen(false);
  const openSignOutConfirm = () => setSignOutConfirmOpen(true);
  const closeSignOutConfirm = () => setSignOutConfirmOpen(false);
  const connection = useSignInModalConnection({
    signInModalOpen,
    openSignInModal,
    closeSignInModal,
  });

  const value: AuthModals = {
    signInModalOpen,
    openSignInModal,
    closeSignInModal,
    signOutConfirmOpen,
    openSignOutConfirm,
    closeSignOutConfirm,
  };

  return (
    <Ctx value={value}>
      {props.children}
      <SignInModalSlot
        signInModal={props.signInModal}
        connection={connection}
      />
      <Show when={signOutConfirmOpen()}>
        {createComponent(props.signOutModal, {
          get visible() {
            return signOutConfirmOpen();
          },
          onClose: closeSignOutConfirm,
          signOut,
        })}
      </Show>
    </Ctx>
  );
}

function useSignInModalConnection(args: {
  signInModalOpen: Accessor<boolean>;
  openSignInModal: () => void;
  closeSignInModal: () => void;
}) {
  const apiUrl = useConfigService().getApiUrl();
  const { signInWith, createSeparateAccount } = useSignIn();
  const capabilities = useSignInCapabilities();
  const signInLog = useLogger('auth-sign-in');
  const { pending, isHydrated } = useSignInPending();
  const resumePending = createMemo(() => isHydrated() && pending() !== null);

  createEffect(
    () => resumePending(),
    (value) => {
      if (value) args.openSignInModal();
    },
    { defer: true }
  );

  const onError = (err: Error) => {
    signInLog.error('sign in failed', { error: err.message });
  };

  const apiReachable = apiUrl.trim().length > 0;
  const methodsLoading = createMemo(() => !capabilities.ready);
  const providers = createMemo<readonly OauthProviderId[]>(() => {
    if (methodsLoading() || !apiReachable) return [];
    return [
      ...(capabilities.google ? (['google'] as const) : []),
      ...(capabilities.apple ? (['apple'] as const) : []),
    ];
  });
  const anyMethod = createMemo(() => providers().length > 0);
  const visible = createMemo(() => args.signInModalOpen() || resumePending());
  const signInUnavailableReason = createMemo<string | null>(() =>
    methodsLoading() || anyMethod()
      ? null
      : apiReachable
        ? NO_SIGN_IN_METHODS_REASON
        : HOSTED_SIGN_IN_UNAVAILABLE_REASON
  );
  return {
    visible,
    onClose: args.closeSignInModal,
    resumePending,
    methodsLoading,
    providers,
    signInUnavailableReason,
    onSignIn: async (provider: OauthProviderId, options?: SignInOptions) => {
      await signInWith(provider, options);
    },
    onCreateSeparate: async (token: string) => {
      await createSeparateAccount(token);
    },
    onError,
  };
}

export function useAuthModals(): AuthModals {
  return useContext(Ctx);
}

export function useSignInModal(): {
  open: () => void;
  close: () => void;
  isOpen: Accessor<boolean>;
} {
  const m = useAuthModals();
  return {
    open: m.openSignInModal,
    close: m.closeSignInModal,
    isOpen: m.signInModalOpen,
  };
}

export function useSignOutModal(): {
  open: () => void;
  close: () => void;
  isOpen: Accessor<boolean>;
} {
  const m = useAuthModals();
  return {
    open: m.openSignOutConfirm,
    close: m.closeSignOutConfirm,
    isOpen: m.signOutConfirmOpen,
  };
}
