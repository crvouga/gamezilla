/** Measured by the metrics backend: see libs/observability-server-ts/src/slo-indicators.ts. */

import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'changes-reach-everyone',
    slis: [
      'own-changes-shown-within-fifty-milliseconds',
      'own-changes-shown-within-a-tenth-of-a-second',
      'loads-within-three-tenths-of-a-second',
      'loads-within-three-quarters-of-a-second',
      'loads-within-two-seconds',
      'saves-confirmed-within-three-tenths-of-a-second',
      'saves-confirmed-within-three-quarters-of-a-second',
      'saves-confirmed-within-two-seconds',
      'others-changes-shown-within-a-fifth-of-a-second',
      'others-changes-shown-within-a-second',
      'reconnects-within-two-seconds',
      'reconnects-within-five-seconds',
      'stored-answers-within-twenty-five-milliseconds',
      'stored-answers-within-a-tenth-of-a-second',
      'changes-sent-on-within-a-quarter-second',
      'changes-sent-on-within-a-second',
      'reconnections-that-succeed',
      'waiting-changes-sent-within-ten-seconds',
      'changes-kept-exactly',
    ],
  })
);
