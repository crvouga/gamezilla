import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ActionNotice } from '@pkgs/ui-root-client-ts/action-notice';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type ContentConnectionStatusViewProps = {
  readonly children: JSX.Element;
  readonly online: boolean;
  /** Why the last sync failed while online; null when it did not. */
  readonly lastError: string | null;
  readonly onReconnect: () => void;
};

/**
 * The connection's notices float over the screen, outside its flow: the
 * board and its commands never move or resize when the connection comes or
 * goes, and a notice never runs edge to edge. Puzzles still arriving are
 * never announced here: each screen waits only for the rows it lacks, in
 * place of the content it is waiting for.
 */
export function ContentConnectionStatusView(
  props: ContentConnectionStatusViewProps
): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      {props.children}
      <ToastStack placement="above-commands" persistent>
        <Show when={props.online && props.lastError}>
          {(error) => (
            <ErrorState
              variant="compact"
              title={t`Changes have not reached your other devices`}
              body={error()}
              retry={{ label: t`Reconnect`, onClick: props.onReconnect }}
            />
          )}
        </Show>
        <Show when={!props.online}>
          <ActionNotice
            title={t`You are offline`}
            body={t`Available puzzles and your saved work stay on this device. Changes share when connected.`}
            action={{ label: t`Reconnect`, onClick: props.onReconnect }}
            dataSet={{ testid: 'content-offline' }}
          />
        </Show>
      </ToastStack>
    </>
  );
}
