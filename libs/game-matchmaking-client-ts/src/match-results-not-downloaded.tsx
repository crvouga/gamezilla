import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';

/**
 * Why the person's match results are not on this device, worded the same in
 * the match activity and the leaderboard: offline until they reconnect, or a
 * download that failed and can be tried again.
 */
export function MatchResultsNotDownloaded(props: {
  readonly sync: 'offline' | 'failed';
  readonly onRetry: () => void;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.sync === 'offline'}>
        <ErrorState
          variant="compact"
          title={<Trans>Your match results aren’t on this device yet</Trans>}
          body={<Trans>Reconnect and they will download automatically.</Trans>}
          retry={{ onClick: () => props.onRetry() }}
        />
      </Match>
      <Match when={props.sync === 'failed'}>
        <ErrorState
          variant="compact"
          title={<Trans>Match results couldn’t load</Trans>}
          body={<Trans>Try again to download your results.</Trans>}
          retry={{ onClick: () => props.onRetry() }}
        />
      </Match>
    </Switch>
  );
}
