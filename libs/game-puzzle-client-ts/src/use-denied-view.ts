import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import type { Accessor } from 'solid-js';

const NOT_DENIED: Decision = { allowed: true, policyVersion: '' };

export function useDeniedView(props: {
  readonly decision: Decision | null;
  readonly icon?: IconComponent | undefined;
  readonly testId?: string | undefined;
}): Accessor<DenialView | undefined> {
  const view = useDenialView({
    get decision() {
      return props.decision ?? NOT_DENIED;
    },
    get icon() {
      return props.icon;
    },
    get testId() {
      return props.testId;
    },
  });
  return () =>
    props.decision === null || props.decision.allowed ? undefined : view();
}
