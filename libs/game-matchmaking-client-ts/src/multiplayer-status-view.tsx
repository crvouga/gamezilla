import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import {
  EmptyState,
  type EmptyStateAction,
} from '@pkgs/ui-root-client-ts/empty-state';
import { MatchmakingArt } from '@pkgs/ui-root-client-ts/illustration';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';
import {
  MultiplayerMenuPlace,
  type MultiplayerPlaceFrame,
} from './multiplayer-place-frame';

function DeniedWithWayBack(props: {
  readonly denial: DenialView;
  readonly title: string;
  readonly onLeave: () => void;
}): JSX.Element {
  const back = (): EmptyStateAction => ({
    label: <Trans>Back to {props.title}</Trans>,
    onClick: () => props.onLeave(),
  });
  const forward = (): EmptyStateAction | undefined => {
    const action = props.denial.action;
    return action === undefined
      ? undefined
      : { label: action.label, onClick: () => action.onPress() };
  };
  return (
    <EmptyState
      icon={props.denial.icon}
      variant="compact"
      role="status"
      title={props.denial.title}
      body={props.denial.body}
      action={forward() ?? back()}
      secondaryAction={forward() === undefined ? undefined : back()}
      dataSet={props.denial.dataSet}
    />
  );
}

/**
 * Why there is nothing to do here, and what to do about it: the game and
 * the search are still being read, the person may not see them (with the
 * way forward the denial unlocks), or the space's host has no game to
 * watch (with the way back to the game's choices).
 */
export function MultiplayerStatusView(
  props: MultiplayerPlaceFrame & {
    readonly title: string;
    /** Set in the `denied` stage. */
    readonly denial: DenialView | undefined;
    /** Leaves finding an opponent for the game's choices. */
    readonly onLeave: () => void;
  }
): JSX.Element {
  return (
    <MultiplayerMenuPlace {...props} title={props.title}>
      <Switch>
        <Match when={props.stage === 'denied' ? props.denial : undefined}>
          {(denial) => (
            <DeniedWithWayBack
              denial={denial()}
              title={props.title}
              onLeave={props.onLeave}
            />
          )}
        </Match>
        <Match when={props.stage === 'unavailable'}>
          <EmptyState
            icon={MatchmakingArt}
            variant="compact"
            role="status"
            title={<Trans>No game to watch here</Trans>}
            body={
              <Trans>
                No multiplayer game is available to you. The host of this space
                has not found an opponent.
              </Trans>
            }
            action={{
              label: <Trans>Back to {props.title}</Trans>,
              onClick: () => props.onLeave(),
            }}
            dataSet={{ testid: 'multiplayer-unavailable' }}
          />
        </Match>
        <Match when={props.stage === 'loading'}>
          <LoadingState
            variant="compact"
            caption={<Trans>Loading the game…</Trans>}
            dataSet={{ testid: 'multiplayer-loading' }}
          />
        </Match>
      </Switch>
    </MultiplayerMenuPlace>
  );
}
