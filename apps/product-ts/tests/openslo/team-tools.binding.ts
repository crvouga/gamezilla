import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({ spec: 'team-tools', slis: ['team-tool-checks-passing'] })
);
