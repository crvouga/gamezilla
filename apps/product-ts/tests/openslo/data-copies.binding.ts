import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'data-copies',
    slis: ['data-copy-checks-passing', 'copies-brought-back'],
  })
);
