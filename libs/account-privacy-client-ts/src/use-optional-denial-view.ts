import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { type Accessor, createMemo } from 'solid-js';

const NO_DENIAL: Decision = { allowed: true, policyVersion: '' };

export function useOptionalDenialView(
  decision: Accessor<Decision | null>,
  testId: string
): Accessor<DenialView | undefined> {
  const view = useDenialView({
    get decision() {
      return decision() ?? NO_DENIAL;
    },
    testId,
  });
  return createMemo(() => (decision() === null ? undefined : view()));
}
