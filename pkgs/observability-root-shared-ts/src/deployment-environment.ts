export type TelemetryEnvironment = string;

export function deploymentTelemetryEnvironment(
  deployment: string | undefined
): TelemetryEnvironment {
  const name = deployment?.trim() ?? '';
  return name.length > 0 ? name : 'local';
}

export const UNSTATED_ENVIRONMENT = 'unstated';

export const PROBE_ENVIRONMENT = 'health-probe';
