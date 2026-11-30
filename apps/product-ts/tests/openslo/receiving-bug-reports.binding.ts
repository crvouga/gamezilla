import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'receiving-bug-reports',
    slis: ['bug-report-checks-passing'],
  })
);
