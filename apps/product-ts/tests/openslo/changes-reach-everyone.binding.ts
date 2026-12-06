import { bindObjectives } from '@pkgs/openslo-shared-ts/registry';
import { liveMetricBinding } from './live-metrics';

bindObjectives(
  liveMetricBinding({
    spec: 'changes-reach-everyone',
    slis: [
      'own-changes-shown-within-twenty-five-milliseconds',
      'own-changes-shown-within-fifty-milliseconds',
      'loads-within-a-hundred-and-fifty-milliseconds',
      'loads-within-two-fifths-of-a-second',
      'loads-within-a-second',
      'saves-confirmed-within-a-hundred-and-fifty-milliseconds',
      'saves-confirmed-within-two-fifths-of-a-second',
      'saves-confirmed-within-a-second',
      'others-changes-shown-within-a-hundred-and-fifty-milliseconds',
      'others-changes-shown-within-half-a-second',
      'reconnects-within-a-second',
      'reconnects-within-two-and-a-half-seconds',
      'stored-answers-within-fifteen-milliseconds',
      'stored-answers-within-fifty-milliseconds',
      'changes-sent-on-within-a-hundred-and-fifty-milliseconds',
      'changes-sent-on-within-half-a-second',
      'reconnections-that-succeed',
      'waiting-changes-sent-within-five-seconds',
      'changes-kept-exactly',
    ],
  })
);
