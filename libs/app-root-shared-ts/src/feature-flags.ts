import {
  type FeatureFlagOverrides,
  parseFeatureFlagOverrides,
} from '@libs/app-config-shared-ts/feature-flags';
import type { ApiWorkerEnv } from './env';

export function readFeatureFlagOverrides(
  env: Pick<ApiWorkerEnv, 'FEATURE_FLAG_OVERRIDES'>
): FeatureFlagOverrides {
  return parseFeatureFlagOverrides(env.FEATURE_FLAG_OVERRIDES);
}
