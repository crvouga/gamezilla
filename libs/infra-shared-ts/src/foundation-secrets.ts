import secretNames from '../tofu/stacks/foundation/secrets.json';

export type FoundationSecretNames = {
  readonly human: readonly string[];
  readonly shared: readonly string[];
  readonly shared_derived: readonly string[];
  readonly shared_derived_variables: readonly string[];
  readonly generated: readonly string[];
  readonly placeholders: readonly string[];
  readonly derived: readonly string[];
  readonly derived_variables: readonly string[];
  readonly bootstrap: readonly string[];
};

export const FOUNDATION_SECRETS: FoundationSecretNames = secretNames;
