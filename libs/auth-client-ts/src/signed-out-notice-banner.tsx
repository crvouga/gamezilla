import type { JSX } from '@solidjs/web';
import { useSignInModal } from './auth-modals-context';
import { useSignedOutNotice } from './signed-out-notice';
import { SignedOutNoticeBannerView } from './signed-out-notice-banner-view';

export function SignedOutNoticeBanner(): JSX.Element {
  const { notice, dismiss } = useSignedOutNotice();
  const { open: openSignIn } = useSignInModal();
  return (
    <SignedOutNoticeBannerView
      visible={notice() !== null}
      unshared={notice()?.unshared ?? 0}
      onDismiss={() => void dismiss()}
      onSignIn={openSignIn}
    />
  );
}
