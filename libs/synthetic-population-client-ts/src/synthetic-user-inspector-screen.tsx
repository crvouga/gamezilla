import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { useLocalSearchParams } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { SyntheticUserInspectorScreenView } from './synthetic-user-inspector-screen-view';
import { useSyntheticUser } from './use-synthetic-user';

function InspectorContent(): JSX.Element {
  const params = useLocalSearchParams();
  const user = useSyntheticUser(() => params()['id'] ?? '');
  return (
    <SyntheticUserInspectorScreenView
      user={user.shown()}
      snapshot={user.snapshot()}
      loading={user.loading()}
      failed={user.failed()}
      onRefresh={() => {
        void user.reread();
      }}
      onInspect={() => user.command('inspect')}
    />
  );
}

/** `/admin/observatory/synthetic-users/:id/inspector`: wires `SyntheticUserInspectorScreenView`. */
export function SyntheticUserInspectorScreen(): JSX.Element {
  const decision = useDecision(PERMISSION.syntheticPopulationInspect);
  return (
    <DecisionGate
      decision={decision()}
      testId="synthetic-population-inspect-denied"
      denied={(denial) => (
        <SyntheticUserInspectorScreenView
          denial={denial}
          user={undefined}
          snapshot={null}
          loading={false}
          failed={false}
          onRefresh={() => undefined}
          onInspect={async () => undefined}
        />
      )}
    >
      <InspectorContent />
    </DecisionGate>
  );
}
