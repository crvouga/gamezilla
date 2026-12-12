import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import {
  EmptyState,
  type EmptyStateAction,
} from '@pkgs/ui-root-client-ts/empty-state';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';

export type MultiplayerLinkStatus =
  | 'opening'
  | 'limited'
  | 'failed'
  | 'unavailable';

export type MultiplayerLinkScreenViewProps = {
  readonly status: MultiplayerLinkStatus;
  /** Why the person cannot open another space, while `limited`. */
  readonly denial?: DenialView | undefined;
  readonly onRetry: () => void;
  readonly onGoToSpaces: () => void;
};

/**
 * The space limit: its own way forward (See plans) when it has one, and
 * always the way to Spaces, where a hosted space is stopped to open another.
 */
function Limited(props: {
  readonly denial: DenialView;
  readonly onGoToSpaces: () => void;
}): JSX.Element {
  const { t } = useLingui();
  const spaces = (): EmptyStateAction => ({
    label: t`Go to Spaces`,
    onClick: () => props.onGoToSpaces(),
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
      title={props.denial.title}
      body={props.denial.body}
      action={forward() ?? spaces()}
      secondaryAction={forward() === undefined ? undefined : spaces()}
      dataSet={props.denial.dataSet}
    />
  );
}

function Opening(props: MultiplayerLinkScreenViewProps): JSX.Element {
  const { t } = useLingui();
  return (
    <ContentScreen
      screenId="multiplayer-link"
      breadcrumbs={[{ name: <Trans>Multiplayer</Trans> }]}
      dataSet={{ testid: 'multiplayer-link-screen' }}
    >
      <Switch fallback={<LoadingState />}>
        <Match when={props.status === 'limited' ? props.denial : undefined}>
          {(denial) => (
            <Limited denial={denial()} onGoToSpaces={props.onGoToSpaces} />
          )}
        </Match>
        <Match when={props.status === 'failed'}>
          <ErrorState
            title={t`Couldn’t open multiplayer`}
            body={t`Your space didn’t open this time. Nothing you had is lost. Try again, or go to Spaces.`}
            retry={{
              label: t`Try again`,
              onClick: () => props.onRetry(),
              dataSet: { testid: 'multiplayer-link-retry' },
            }}
            secondary={{
              label: t`Go to Spaces`,
              onClick: () => props.onGoToSpaces(),
            }}
            dataSet={{ testid: 'multiplayer-link-failed' }}
          />
        </Match>
      </Switch>
    </ContentScreen>
  );
}

/**
 * What a game's multiplayer link opens to, presentational: going to the
 * person's own space, why they cannot open another, a way to try again or
 * go to Spaces when opening failed, or an out-of-date link.
 */
export function MultiplayerLinkScreenView(
  props: MultiplayerLinkScreenViewProps
): JSX.Element {
  return (
    <Show
      when={props.status === 'unavailable'}
      fallback={<Opening {...props} />}
    >
      <ContentScreen screenId="multiplayer-link-unavailable" breadcrumbs={[]}>
        <ErrorState
          title={<Trans>This game is unavailable.</Trans>}
          body={
            <Trans>
              The link may be out of date. Pick a game from your list.
            </Trans>
          }
          secondary={{
            label: <Trans>Go to Spaces</Trans>,
            onClick: () => props.onGoToSpaces(),
          }}
        />
      </ContentScreen>
    </Show>
  );
}
