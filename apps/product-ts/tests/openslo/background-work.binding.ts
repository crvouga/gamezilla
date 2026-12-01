import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'background-work',
    slis: [
      'background-runs-completing',
      'queued-work-started-within-a-minute',
      'deliveries-not-given-up',
      'notices-delivered-within-a-minute',
      'minutes-with-no-queued-work-stuck-over-five-minutes',
    ],
  })
);
