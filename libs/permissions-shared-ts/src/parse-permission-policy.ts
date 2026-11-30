import { parsePolicy } from '@pkgs/permissions-shared-ts/parse';
import type { PermissionPolicy } from '@pkgs/permissions-shared-ts/policy';

import type { AppLimit, AppPolicyKey } from './permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from './permission-policy';

function coerceJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function parsePermissionPolicy(
  raw: unknown
): PermissionPolicy<AppPolicyKey, AppLimit> {
  const result = parsePolicy<AppPolicyKey, AppLimit>(coerceJsonValue(raw));
  return result.ok ? result.policy : DEFAULT_PERMISSION_POLICY;
}
