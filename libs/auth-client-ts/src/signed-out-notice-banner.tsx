import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { DismissibleBanner } from '@pkgs/ui-root-client-ts/dismissible-top-banner';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

import { useSignInModal } from './auth-modals-context';
import { useSignedOutNotice } from './signed-out-notice';

export type SignedOutNoticeBannerViewProps = {
  /** This device's sign-in ended and the notice is not dismissed. */
  readonly visible: boolean;
  /** Changes made here that had not been shared when sign-in ended. */
  readonly unshared: number;
  readonly onDismiss: () => void;
  readonly onSignIn: () => void;
};

/**
 * The top banner after this device was signed out from elsewhere or its
 * sign-in ran out, presentational: what happened, whether unshared changes
 * were lost, and Sign in. `SignedOutNoticeBanner` reads the stored notice.
 */
export function SignedOutNoticeBannerView(
  props: SignedOutNoticeBannerViewProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <DismissibleBanner
      visible={props.visible}
      onDismiss={() => props.onDismiss()}
      position="top"
      tone="warning"
      title={t`You were signed out on this device`}
      subtitle={
        <Show
          when={props.unshared > 0}
          fallback={
            <Trans>
              Your sign-in here ended, from another device or because it ran
              out. Sign in again to carry on.
            </Trans>
          }
        >
          <Trans>
            Your sign-in here ended, from another device or because it ran out.
            Changes made here that had not been shared yet were not kept.
          </Trans>
        </Show>
      }
      actionLabel={t`Sign in`}
      onActionClick={() => props.onSignIn()}
      actionDataSet={{ testid: Handles.signedOutNoticeSignIn }}
      dataSet={{
        testid: Handles.signedOutNotice,
        unshared: props.unshared > 0 ? 'not-kept' : 'none',
      }}
    />
  );
}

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
