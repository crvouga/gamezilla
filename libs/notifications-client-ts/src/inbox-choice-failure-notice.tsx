import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import type { InboxChoiceFailure } from './inbox-choice-failure';

export function useInboxChoiceFailureText(): (
  failure: InboxChoiceFailure
) => string {
  const { t } = useLingui();
  return (failure) => {
    if (failure === 'connection-missing') return t`The connection is missing.`;
    if (failure === 'refused')
      return t`That change wasn't made. The item may no longer be in your inbox.`;
    return t`That change wasn't made. Try again in a moment.`;
  };
}

/** What the person is told when an inbox choice did not happen. */
export function InboxChoiceFailureNotice(props: {
  readonly failure: InboxChoiceFailure;
}): JSX.Element {
  const text = useInboxChoiceFailureText();
  return (
    <Switch>
      <Match when={props.failure === 'connection-missing'}>
        <Notice
          tone="error"
          icon={WifiOffIcon}
          dataSet={{ testid: Handles.notificationsConnectionMissing }}
        >
          {text('connection-missing')}
        </Notice>
      </Match>
      <Match when={props.failure === 'refused'}>
        <Notice
          tone="error"
          dataSet={{ testid: Handles.notificationsChoiceRefused }}
        >
          {text('refused')}
        </Notice>
      </Match>
      <Match when={props.failure === 'failed'}>
        <Notice
          tone="error"
          dataSet={{ testid: Handles.notificationsChoiceFailed }}
        >
          {text('failed')}
        </Notice>
      </Match>
    </Switch>
  );
}
