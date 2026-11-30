import type { MetricContract } from './metric-contract';
import { createMetric } from './metric-contract';

export const MUTATION_REPLAY_OUTCOMES = [
  'applied',
  'duplicate',
  'rejected',
  'failed',
] as const;
export type MutationReplayOutcome = (typeof MUTATION_REPLAY_OUTCOMES)[number];

export const MUTATION_REPLAYS_METRIC: MetricContract = {
  name: 'sync.mutation.replays',
  description: 'Server replays of queued client writes, by outcome',
  type: 'counter',
  unit: '{replay}',
  dimensions: { 'app.mutation.outcome': MUTATION_REPLAY_OUTCOMES },
};

export function createMutationReplayMetric(): (
  outcome: MutationReplayOutcome
) => void {
  const count = createMetric(MUTATION_REPLAYS_METRIC);
  return (outcome) => {
    count(1, { 'app.mutation.outcome': outcome });
  };
}
