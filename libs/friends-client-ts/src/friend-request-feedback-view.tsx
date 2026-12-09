import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import { useFriendRequestErrorText } from './friend-request-error-label';

export type FriendRequestOutcome =
  | { readonly status: 'pending'; readonly online: boolean }
  | { readonly status: 'rejected'; readonly code: string };

/** Presentational: the outcome of a friend request beside the profile. */
export function FriendRequestFeedbackView(props: {
  readonly outcome: FriendRequestOutcome | null;
}): JSX.Element {
  const errorText = useFriendRequestErrorText();
  return (
    <Switch>
      <Match
        when={props.outcome?.status === 'pending' ? props.outcome : undefined}
      >
        {(pending) => (
          <Notice dataSet={{ testid: Handles.friendRequestPending }}>
            <Switch
              fallback={
                <Trans>
                  Your friend request will be shared when the connection
                  returns.
                </Trans>
              }
            >
              <Match when={pending().online}>
                <Trans>Sharing your friend request…</Trans>
              </Match>
            </Switch>
          </Notice>
        )}
      </Match>
      <Match
        when={props.outcome?.status === 'rejected' ? props.outcome : undefined}
      >
        {(rejected) => (
          <ToastStack>
            <Notice
              tone="error"
              dataSet={{ testid: Handles.friendRequestRefusal }}
            >
              <Trans>Friend request not sent.</Trans>{' '}
              {errorText(rejected().code)}
            </Notice>
          </ToastStack>
        )}
      </Match>
    </Switch>
  );
}
