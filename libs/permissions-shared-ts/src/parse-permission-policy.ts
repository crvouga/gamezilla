import { parsePolicy } from '@pkgs/permissions-shared-ts/parse';
import type { PermissionPolicy } from '@pkgs/permissions-shared-ts/policy';

import {
  ACTION,
  type AppLimit,
  type AppPolicyKey,
  LIMIT,
  PERMISSION,
} from './permission-catalog';
import { DEFAULT_PERMISSION_POLICY } from './permission-policy';

const POLICY_KEYS: readonly string[] = [
  ...Object.values(PERMISSION),
  ...Object.values(ACTION),
];
const LIMIT_KEYS: readonly string[] = Object.values(LIMIT);

function isPolicyKey(value: string): value is AppPolicyKey {
  return POLICY_KEYS.includes(value);
}

function isAppLimit(value: string): value is AppLimit {
  return LIMIT_KEYS.includes(value);
}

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
  const result = parsePolicy(coerceJsonValue(raw), {
    isPermission: isPolicyKey,
    isLimit: isAppLimit,
  });
  return result.ok ? result.policy : DEFAULT_PERMISSION_POLICY;
}
