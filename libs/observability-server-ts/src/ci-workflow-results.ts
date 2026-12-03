import { technicalName } from '@libs/product-identity-shared-ts/technical-names';
import type { MetricContract } from '@pkgs/observability-root-shared-ts/metric-contract';
import { otlpGaugeRequest } from '@pkgs/observability-root-shared-ts/otlp-gauge';

export const CI_WORKFLOWS = ['health', 'verify-nightly'] as const;

export type CiWorkflow = (typeof CI_WORKFLOWS)[number];

export function isCiWorkflow(value: string): value is CiWorkflow {
  return (CI_WORKFLOWS as readonly string[]).includes(value);
}

export const CI_WORKFLOW_DIMENSION = 'app.ci.workflow';

export const CI_WORKFLOW_METRIC: MetricContract = {
  name: 'ci.workflow.result',
  description:
    'One sample per Health or Verify Nightly run on main: 1 when every job passed, 0 when any failed or was cancelled',
  type: 'gauge',
  unit: '{result}',
  dimensions: { [CI_WORKFLOW_DIMENSION]: CI_WORKFLOWS },
  environmentScoped: true,
};

export const CI_SERVICE_NAME = technicalName(['ci']);

export function ciWorkflowResultRequest(input: {
  readonly workflow: CiWorkflow;
  readonly passed: boolean;
  readonly environment: string;
  readonly atMs: number;
  readonly version: string;
}): unknown {
  return otlpGaugeRequest({
    contract: CI_WORKFLOW_METRIC,
    service: { name: CI_SERVICE_NAME, version: input.version },
    environment: input.environment,
    atMs: input.atMs,
    readings: [
      {
        attributes: { [CI_WORKFLOW_DIMENSION]: input.workflow },
        value: input.passed ? 1 : 0,
      },
    ],
  });
}
