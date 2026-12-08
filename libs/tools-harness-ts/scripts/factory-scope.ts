import { type FactoryConfig, protectedMatches } from './factory-config';

export type ScopeInput = {
  readonly labels: readonly string[];
  readonly headRef: string;
  readonly body: string;
  readonly changedPaths: readonly string[];
};

function isFactoryPull(config: FactoryConfig, input: ScopeInput): boolean {
  return (
    input.labels.includes(config.labels.agent) ||
    input.headRef.startsWith('factory/') ||
    /^Factory-Worker:/m.test(input.body)
  );
}

export function allowsGovernance(
  config: FactoryConfig,
  labels: readonly string[]
): boolean {
  return (
    labels.includes(config.labels.allowGovernance) ||
    labels.includes(config.labels.ciFailure)
  );
}

export function scopeViolations(
  config: FactoryConfig,
  input: ScopeInput
): readonly string[] {
  if (!isFactoryPull(config, input)) return [];
  if (input.labels.includes(config.labels.allowGovernance)) return [];
  return protectedMatches(input.changedPaths, config.protectedPaths).map(
    (path) =>
      `${path} is protected; an agent change to it needs the ${config.labels.allowGovernance} label`
  );
}
