import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ModalBody } from '@pkgs/ui-root-client-ts/modal-parts';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import type { JSX } from '@solidjs/web';
import { EmailSignInForm } from './email-sign-in-form';
import { useEmailSignIn } from './use-email-sign-in';

/** Signing in by email: a sheet on a phone, a dialog on a wide window. */
export function EmailSignInSurface(props: {
  visible: boolean;
  onClose: () => void;
  start: (runner: () => Promise<void>) => Promise<void>;
  /** Set when signing in proves an existing account to attach a new method. */
  pendingLink: string | null;
}): JSX.Element {
  const { t } = useLingui();
  const form = useEmailSignIn({
    visible: () => props.visible,
    start: (runner) => props.start(runner),
    pendingLink: () => props.pendingLink,
  });
  return (
    <ResponsiveSurface
      visible={props.visible}
      onClose={props.onClose}
      title={t`Continue with email`}
      presentation="modal"
      stackId="email-sign-in"
    >
      <ModalBody>
        <EmailSignInForm form={form} />
      </ModalBody>
    </ResponsiveSurface>
  );
}
