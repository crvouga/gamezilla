import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import { useUsernameErrorText } from './username-error-label';

export type UsernameChange =
  | { readonly status: 'pending'; readonly online: boolean }
  | { readonly status: 'rejected'; readonly code: string };

type PendingUsernameChange = Extract<UsernameChange, { status: 'pending' }>;
type RejectedUsernameChange = Extract<UsernameChange, { status: 'rejected' }>;

function PendingUsernameNotice(props: {
  readonly change: PendingUsernameChange;
}): JSX.Element {
  return (
    <Notice dataSet={{ testid: Handles.profileUsernamePending }}>
      <Switch
        fallback={
          <Trans>
            Your username change will be shared when the connection returns.
          </Trans>
        }
      >
        <Match when={props.change.online}>
          <Trans>Sharing your username change…</Trans>
        </Match>
      </Switch>
    </Notice>
  );
}

function RejectedUsernameNotice(props: {
  readonly change: RejectedUsernameChange;
  readonly onChoose?: (() => void) | undefined;
}): JSX.Element {
  const testId = Handles.profileUsernameRefusal;
  const errorText = useUsernameErrorText();
  return (
    <Show
      when={props.onChoose}
      fallback={
        <Notice
          tone="error"
          dataSet={{ testid: testId, code: props.change.code }}
        >
          {errorText({ code: props.change.code })}.{' '}
          <Trans>
            This username change could not be shared. Choose another username.
          </Trans>
        </Notice>
      }
    >
      {(choose) => (
        <ErrorState
          variant="compact"
          title={errorText({ code: props.change.code })}
          body={
            <Trans>
              This username change could not be shared. Choose another username.
            </Trans>
          }
          retry={{
            label: <Trans>Choose a username</Trans>,
            onClick: choose(),
          }}
          dataSet={{ testid: testId, code: props.change.code }}
        />
      )}
    </Show>
  );
}

/** Presentational half of `UsernameChangeFeedback`: renders a known outcome. */
export function UsernameChangeFeedbackView(props: {
  readonly change: UsernameChange | null;
  readonly onChoose?: (() => void) | undefined;
}): JSX.Element {
  return (
    <Switch>
      <Match
        when={props.change?.status === 'pending' ? props.change : undefined}
      >
        {(pending) => (
          <ToastStack>
            <PendingUsernameNotice change={pending()} />
          </ToastStack>
        )}
      </Match>
      <Match
        when={props.change?.status === 'rejected' ? props.change : undefined}
      >
        {(rejected) => (
          <ToastStack>
            <RejectedUsernameNotice
              change={rejected()}
              onChoose={props.onChoose}
            />
          </ToastStack>
        )}
      </Match>
    </Switch>
  );
}
