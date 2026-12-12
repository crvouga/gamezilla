import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';

/** What the Profile draws for its match sections while their code downloads, kept small because it ships with the opening code. */
export function MatchActivityFallback(): JSX.Element {
  return (
    <StackVertical gap="lg" dataSet={{ 'waits-in-order': '' }}>
      <Card>
        <H2 size="subtitle">
          <Trans>Match stats</Trans>
        </H2>
        <LoadingState variant="compact" />
      </Card>
      <Card>
        <H2 size="subtitle">
          <Trans>Recent match activity</Trans>
        </H2>
        <LoadingState variant="compact" />
      </Card>
    </StackVertical>
  );
}

export function MatchLeaderboardFallback(): JSX.Element {
  return (
    <Card dataSet={{ testid: 'profile-match-leaderboard' }}>
      <H2 size="subtitle">
        <Trans>Match leaderboard</Trans>
      </H2>
      <LoadingState variant="compact" />
    </Card>
  );
}
