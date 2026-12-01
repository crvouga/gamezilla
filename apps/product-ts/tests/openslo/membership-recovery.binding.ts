import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'membership-recovery',
    slis: [
      'membership-changes-shown-within-fifteen-minutes',
      'minutes-with-no-membership-change-waiting-over-fifteen-minutes',
      'minutes-within-half-an-hour-of-a-full-recheck',
      'membership-rechecks-finishing',
    ],
  })
);
