import { GameSection } from '@pkgs/game-ui-client-ts/game-section';
import { GameStat } from '@pkgs/game-ui-client-ts/game-stat';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { Grid } from '@pkgs/ui-root-client-ts/grid';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { TournamentsArt } from '@pkgs/ui-root-client-ts/illustration';
import { Skeleton } from '@pkgs/ui-root-client-ts/skeleton';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';

function StatPlaceholder(props: { readonly label: JSX.Element }): JSX.Element {
  return (
    <GameStat
      label={props.label}
      value={<Skeleton width="40%" height="title" />}
    />
  );
}

function ResultRowsPlaceholder(): JSX.Element {
  return (
    <StackVertical gap="sm">
      <Skeleton height="row" />
      <Skeleton height="row" />
    </StackVertical>
  );
}

/** The stats card and the recent-activity card, held at the size they fill once the results arrive. */
export function MatchActivityPlaceholder(): JSX.Element {
  return (
    <StackVertical gap="lg">
      <Card>
        <H2 size="subtitle">
          <Trans>Match stats</Trans>
        </H2>
        <Grid columns={3} gap="sm">
          <StatPlaceholder label={<Trans>Finished</Trans>} />
          <StatPlaceholder label={<Trans>Wins</Trans>} />
          <StatPlaceholder label={<Trans>Draws</Trans>} />
        </Grid>
      </Card>
      <Card>
        <H2 size="subtitle">
          <Trans>Recent match activity</Trans>
        </H2>
        <ResultRowsPlaceholder />
      </Card>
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
      trailing={<TournamentsArt />}
      dataSet={{ testid: 'profile-match-leaderboard' }}
    >
      <MatchLeaderboardPlaceholder />
    </GameSection>
  );
}
