import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'privacy-requests',
    slis: ['privacy-requests-done-on-time'],
  })
);
