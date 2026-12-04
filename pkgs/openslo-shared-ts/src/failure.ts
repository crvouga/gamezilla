import type { AlertResponse } from './registry';

export type BurnReading = {
  readonly lookbackWindow: string;
  readonly burn: number | null;
  readonly threshold: number;
  readonly events: number;
};

export type FailedCheck =
  | { readonly kind: 'objective'; readonly objective: string }
  | {
      readonly kind: 'alert';
      readonly policy: string;
      readonly severity: string;
    };

export type ObjectiveFailure = {
  readonly environment: string | null;
  readonly specUri: string;
  readonly slo: string;
  readonly sloDisplayName: string | null;
  readonly sloDescription: string | null;
  readonly check: FailedCheck;
  readonly window: string;
  readonly target: number | null;
  readonly observed: number | null;
  readonly considered: number | null;
  readonly readings: readonly BurnReading[];
  readonly budgetRemaining: number | null;
  readonly response: AlertResponse | null;
  readonly detail: string;
};

export function failureWhere(
  environment: string | null | undefined,
  specUri: string
): string {
  return environment === null || environment === undefined || environment === ''
    ? specUri
    : `[${environment}] ${specUri}`;
}

export function responseText(response: AlertResponse | null): string {
  if (response === null) return '';
  return ` Owner: ${response.owner}. Runbook: ${response.runbook}. Investigate with: ${response.command}`;
}

export function failureMessage(failure: ObjectiveFailure): string {
  const where = failureWhere(failure.environment, failure.specUri);
  if (failure.check.kind === 'alert') return `${where}: ${failure.detail}`;
  return `${where}: ${failure.slo} does not meet "${failure.check.objective}": ${failure.detail}.${responseText(failure.response)}`;
}

export function failureId(failure: ObjectiveFailure): string {
  return failure.check.kind === 'objective'
    ? `objective:${failure.slo}:${failure.check.objective}`
    : `alert:${failure.slo}:${failure.check.policy}`;
}

export function isObjectiveFailure(value: unknown): value is ObjectiveFailure {
  if (!isRecord(value)) return false;
  return (
    hasStringFields(value, ['specUri', 'slo', 'window', 'detail']) &&
    Array.isArray(value['readings']) &&
    isFailedCheck(value['check'])
  );
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function hasStringFields(
  value: Readonly<Record<string, unknown>>,
  fields: readonly string[]
): boolean {
  return fields.every((field) => typeof value[field] === 'string');
}

function isFailedCheck(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return value['kind'] === 'objective' || value['kind'] === 'alert';
}
