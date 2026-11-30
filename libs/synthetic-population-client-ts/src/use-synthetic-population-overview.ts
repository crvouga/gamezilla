import { createLiveRead } from '@pkgs/async-root-client-ts/live-read';
import { useSyntheticPopulationApi } from './synthetic-population-api';
import {
  useRefreshWithoutUpdates,
  useSyntheticPopulationUpdates,
} from './use-synthetic-population-updates';

const REFRESH_MS = 5_000;

export function useSyntheticPopulationOverview() {
  const api = useSyntheticPopulationApi();
  const overview = createLiveRead(
    () => true,
    () => api.overview()
  );
  useSyntheticPopulationUpdates(overview.reread);
  useRefreshWithoutUpdates(overview.reread, REFRESH_MS);
  return overview;
}
