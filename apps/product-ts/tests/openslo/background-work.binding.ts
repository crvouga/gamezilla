/** Measured by the metrics backend: see libs/observability-server-ts/src/slo-indicators.ts. */

import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'background-work',
    slis: [
      'background-runs-completing',
      'queued-work-started-within-a-minute',
      'deliveries-not-given-up',
      'notices-delivered-within-a-minute',
    ],
  })
);
