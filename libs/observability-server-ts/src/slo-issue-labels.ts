export const SLO_FAILURE_LABEL = 'slo-failure';

export const INCIDENT_LABEL = 'incident';

export const FACTORY_READY_LABEL = 'agent-ready';

export function failureLabels(): readonly string[] {
  return [SLO_FAILURE_LABEL, FACTORY_READY_LABEL];
}

export function incidentLabels(): readonly string[] {
  return [...failureLabels(), INCIDENT_LABEL];
}
