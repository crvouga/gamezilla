import type { Decision } from '@pkgs/permissions-shared-ts/decision';

function isDecision(value: unknown): value is Decision {
  return (
    typeof value === 'object' &&
    value !== null &&
    'allowed' in value &&
    typeof value.allowed === 'boolean' &&
    'policyVersion' in value &&
    typeof value.policyVersion === 'string'
  );
}

export function refusalDecisionOf(
  meta: Readonly<Record<string, unknown>> | undefined
): Decision | undefined {
  const candidate = meta?.['decision'];
  return isDecision(candidate) ? candidate : undefined;
}
