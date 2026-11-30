/** Measured by the metrics backend: see libs/observability-server-ts/src/slo-indicators.ts. */

import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'responsive-screens',
    slis: [
      'taps-and-keys-shown-within-fifty-milliseconds',
      'taps-and-keys-shown-within-a-fifth-of-a-second',
      'screens-open-within-a-tenth-of-a-second',
      'screens-open-within-three-tenths-of-a-second',
      'screens-returned-to-within-a-tenth-of-a-second',
      'resizing-keeps-up',
      'screens-that-stay-still',
    ],
  })
);
