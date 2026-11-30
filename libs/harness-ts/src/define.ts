import {
  defineParameterType,
  stepsFor,
} from '@pkgs/gherkin-shared-ts/registry';
import { SPEC_PARAMETER_TYPES } from './spec-parameter-types';
import type { HarnessWorld } from './spec-world';

for (const spec of SPEC_PARAMETER_TYPES) {
  defineParameterType(spec);
}

export const { Given, When, Then, Step } = stepsFor<HarnessWorld>();
