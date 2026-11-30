import { useSignInModal } from '@libs/auth-client-ts/auth-modals-provider';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';

import { unlockCtaLabel, unlockCtaRoute } from './unlock-copy';
import { usePermissions } from './use-permissions';

export type Unlock = {
  readonly label: (decision: Decision) => string | undefined;
  readonly run: (decision: Decision) => void;
};

export function useUnlock(): Unlock {
  const permissions = usePermissions();
  const signIn = useSignInModal();
  const router = useRouter();
  const target = (decision: Decision): string | undefined =>
    permissions.unlock(decision)?.ctaTarget;
  return {
    label: (decision) => unlockCtaLabel(target(decision)),
    run: (decision) => {
      const cta = target(decision);
      if (cta === undefined) return;
      if (cta === 'signup') {
        signIn.open();
        return;
      }
      const route = unlockCtaRoute(cta);
      if (route !== undefined) router.push(route);
    },
  };
}
