import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { MetricStrip } from '@pkgs/ui-root-client-ts/metric-strip';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import type { JSX } from '@solidjs/web';

function ResultRowsPlaceholder(): JSX.Element {
  return <LoadingState variant="compact" />;
}

/** A titled block of the match record, on the profile's own surface. */
export function MatchSection(props: {
  readonly title: JSX.Element;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <StackVertical gap="sm">
      <H2 size="subtitle">{props.title}</H2>
      {props.children}
    </StackVertical>
  );
}

/** The stats and the recent activity, held at the size they fill once the results arrive. */
export function MatchActivityPlaceholder(): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="xl">
      <MatchSection title={<Trans>Match stats</Trans>}>
        <MetricStrip
          aria-label={t`Match stats`}
          metrics={[
            { label: <Trans>Finished</Trans>, value: <Spinner size="sm" /> },
            { label: <Trans>Wins</Trans>, value: <Spinner size="sm" /> },
            { label: <Trans>Draws</Trans>, value: <Spinner size="sm" /> },
          ]}
        />
      </MatchSection>
      <MatchSection title={<Trans>Recent match activity</Trans>}>
        <Surface kind="panel">
          <ResultRowsPlaceholder />
        </Surface>
      </MatchSection>
    </StackVertical>
  );
}

/** The leaderboard rows, held while the standings arrive. */
export function MatchLeaderboardPlaceholder(): JSX.Element {
  return <ResultRowsPlaceholder />;
}

/** The leaderboard card with its title, held while permission or standings arrive. */
export function MatchLeaderboardSectionPlaceholder(): JSX.Element {
  return (
    <GameSection
      title={<Trans>Match leaderboard</Trans>}
      dataSet={{ testid: 'profile-match-leaderboard' }}
    >
      <MatchLeaderboardPlaceholder />
    </GameSection>
  );
}
