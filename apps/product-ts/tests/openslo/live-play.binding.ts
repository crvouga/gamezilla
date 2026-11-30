/** Measured by the metrics backend: see libs/observability-server-ts/src/slo-indicators.ts. */

import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'live-play',
    slis: [
      'play-refreshes-on-time',
      'matched-games-ready-within-five-seconds',
      'next-puzzles-ready-within-a-second',
    ],
  })
);
