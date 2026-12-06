import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'starting-the-app',
    slis: [
      'cold-launches-usable-within-a-second',
      'cold-launches-usable-within-two-seconds',
      'relaunches-usable-within-half-a-second',
      'relaunches-usable-within-a-second',
      'first-paint-within-three-quarters-of-a-second',
      'startups-within-the-code-budget',
    ],
  })
);
