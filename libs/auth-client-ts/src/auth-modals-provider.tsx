import type { JSX } from '@solidjs/web';
import { AuthModalsProviderCore } from './auth-modals-context';
import { SignInModal } from './sign-in-modal';
import { SignOutConfirmationModal } from './sign-out-confirmation-modal';

export {
  type AuthModals,
  AuthModalsProviderCore,
  useAuthModals,
  useSignInModal,
  useSignOutModal,
} from './auth-modals-context';

/**
 * Owns just the open/close state for the sign-in modal and the sign-out
 * confirmation modal, plus mounts the modals themselves. Auth state
 * (`useCurrentUser`, `useFreshAuthToken`, etc.) is intentionally not exposed
 * here — components read those hooks directly.
 */
export function AuthModalsProvider(props: {
  children: JSX.Element;
}): JSX.Element {
  return (
    <AuthModalsProviderCore
      signInModal={SignInModal}
      signOutModal={SignOutConfirmationModal}
    >
      {props.children}
    </AuthModalsProviderCore>
  );
}
