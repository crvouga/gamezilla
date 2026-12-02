import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { DenialSurfaceView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

function RefusalNotice(props: {
  readonly searching: boolean;
  readonly error: string;
}): JSX.Element {
  return (
    <Show
      when={props.searching}
      fallback={
        <ErrorState
          variant="compact"
          title={<Trans>That didn't go through</Trans>}
          body={props.error}
          dataSet={{ testid: 'multiplayer-error' }}
        />
      }
    >
      <ErrorState
        variant="compact"
        title={<Trans>Couldn't stop the search</Trans>}
        body={
          <Trans>
            You're still looking for an opponent. Press Stop to try again.
          </Trans>
        }
        dataSet={{ testid: 'multiplayer-error' }}
      />
    </Show>
  );
}

function OfflineNotice(): JSX.Element {
  return (
    <Notice
      tone="warning"
      icon={WifiOffIcon}
      dataSet={{ testid: 'multiplayer-offline' }}
    >
      <Text variant="inherit" role="status">
        <Trans>
          You're offline. Matchmaking picks up where it was when the connection
          returns.
        </Trans>
      </Text>
    </Notice>
  );
}

/**
 * Above the game: a command the person may not give (finishing the current
 * game first, signing in), a refused command, and being offline.
 */
export function MultiplayerNotices(props: {
  readonly denial: DenialView | undefined;
  readonly error: string | null;
  readonly online: boolean;
  /** A search is running: a refusal then is about stopping it. */
  readonly searching?: boolean | undefined;
  /**
   * A game in play: no connection is said on its status line instead (a
   * search says it in its own card).
   */
  readonly playing?: boolean | undefined;
  /**
   * The home's dock says no connection, and why searching is refused, over
   * its command instead.
   */
  readonly docked?: boolean | undefined;
}): JSX.Element {
  return (
    <>
      <Show when={props.docked === true ? undefined : props.denial}>
        {(denied) => <DenialSurfaceView denial={denied()} />}
      </Show>
      <ToastStack>
        <Show when={props.error}>
          {(error) => (
            <RefusalNotice
              searching={props.searching === true}
              error={error()}
            />
          )}
        </Show>
        <Show
          when={
            !props.online &&
            props.playing !== true &&
            props.searching !== true &&
            props.docked !== true
          }
        >
          <OfflineNotice />
        </Show>
      </ToastStack>
    </>
  );
}

/** No connection, on a matched game's status line beside its commands. */
export function MultiplayerOfflineLine(): JSX.Element {
  return (
    <P
      variant="caption"
      tone="warning"
      align="center"
      role="status"
      lines={2}
      testId="multiplayer-offline"
    >
      <Trans>Offline. Your move waits for the connection.</Trans>
    </P>
  );
}
