import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'request-success',
    slis: ['people-requests-served', 'changes-saved-first-time'],
  })
);
