/** Measured by the metrics backend: see libs/observability-server-ts/src/slo-indicators.ts. */

import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'starting-the-app',
    slis: [
      'cold-launches-usable-within-a-second-and-a-half',
      'cold-launches-usable-within-three-seconds',
      'relaunches-usable-within-eight-tenths-of-a-second',
      'relaunches-usable-within-a-second-and-a-half',
      'first-paint-within-a-second',
      'startups-within-the-code-budget',
    ],
  })
);
