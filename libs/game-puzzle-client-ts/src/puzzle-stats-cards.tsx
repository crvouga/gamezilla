import type { PuzzleStats } from '@libs/game-puzzle-shared-ts/stats';
import { t } from '@lingui/core/macro';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MetricStrip } from '@pkgs/ui-root-client-ts/metric-strip';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';

function StatValue(props: { value: string; testId?: string }): JSX.Element {
  return (
    <Text variant="inherit" testId={props.testId}>
      {props.value}
    </Text>
  );
}

export type PuzzleStatsCardsProps = {
  stats: PuzzleStats;
};

/** The player's totals, as one quiet strip of figures. */
export function PuzzleStatsCards(props: PuzzleStatsCardsProps): JSX.Element {
  return (
    <MetricStrip
      aria-label={t`Puzzle totals`}
      metrics={[
        {
          label: <Trans>Played</Trans>,
          value: (
            <StatValue
              value={String(props.stats.totalPlayed)}
              testId="chess-stats-played"
            />
          ),
        },
        {
          label: <Trans>Solved</Trans>,
          value: (
            <StatValue
              value={String(props.stats.totalSolved)}
              testId="chess-stats-solved"
            />
          ),
        },
        {
          label: <Trans>Missed</Trans>,
          value: (
            <StatValue
              value={String(props.stats.totalPlayed - props.stats.totalSolved)}
            />
          ),
        },
        {
          label: <Trans>Accuracy</Trans>,
          value: (
            <StatValue
              value={`${props.stats.accuracy}%`}
              testId="chess-stats-accuracy"
            />
          ),
        },
        {
          label: <Trans>Best streak</Trans>,
          value: <StatValue value={String(props.stats.bestStreak)} />,
        },
        {
          label: <Trans>Streak</Trans>,
          value: <StatValue value={String(props.stats.currentStreak)} />,
        },
      ]}
    />
  );
}
