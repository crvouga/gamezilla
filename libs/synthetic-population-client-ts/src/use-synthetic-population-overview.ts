import { syntheticPopulationOverview } from '@libs/synthetic-population-shared-ts/population-queries';
import { usePopulationRead } from './use-population-read';

export function useSyntheticPopulationOverview() {
  return usePopulationRead(syntheticPopulationOverview, () => ({}));
}
