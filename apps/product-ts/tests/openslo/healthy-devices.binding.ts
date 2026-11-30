/** Measured by the metrics backend: see libs/observability-server-ts/src/slo-indicators.ts. */

import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'healthy-devices',
    slis: [
      'visits-without-a-crash',
      'requests-that-reach-the-app',
      'device-storage-opens',
      'idle-memory-within-budget',
      'idle-spells-that-stay-quiet',
    ],
  })
);
