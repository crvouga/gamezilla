import { useSignOutModal } from '@libs/auth-client-ts/auth-modals-context';
import {
  OBSERVATORY_PATH,
  PUZZLE_CATALOGUE_PATH,
  SYNTHETIC_USERS_PATH,
} from '@libs/observatory-shared-ts/observatory-routes';
import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { AdminDashboardScreenView } from './admin-dashboard-screen-view';

function AdminDashboardContent(): JSX.Element {
  const router = useRouter();
  const signOut = useSignOutModal();
  return (
    <AdminDashboardScreenView
      onObservatory={() => router.push(OBSERVATORY_PATH)}
      onPopulation={() => router.push(SYNTHETIC_USERS_PATH)}
      onPuzzles={() => router.push(PUZZLE_CATALOGUE_PATH)}
      onSignOut={signOut.open}
    />
  );
}

/** `/admin`: the administration dashboard, for administrators only. */
export function AdminDashboardScreen(): JSX.Element {
  const decision = useDecision(PERMISSION.adminAccess);
  return (
    <DecisionGate
      decision={decision()}
      testId="administration-denied"
      denied={(denial) => (
        <AdminDashboardScreenView
          denial={denial}
          onObservatory={() => undefined}
          onPopulation={() => undefined}
          onPuzzles={() => undefined}
          onSignOut={() => undefined}
        />
      )}
    >
      <AdminDashboardContent />
    </DecisionGate>
  );
}
