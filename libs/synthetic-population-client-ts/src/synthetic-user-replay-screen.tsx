import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { useDecision } from '@libs/permissions-client-ts/use-can';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { replaySyntheticUser } from '@libs/synthetic-population-shared-ts/population-operations';
import { useMutationOutcome } from '@pkgs/sync-engine-client-ts/create-query';
import { useLocalSearchParams } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { SyntheticUserReplayScreenView } from './synthetic-user-replay-screen-view';
import { usePopulationOperations } from './use-population-operations';
import { useSyntheticUser } from './use-synthetic-user';

function ReplayContent(): JSX.Element {
  const params = useLocalSearchParams();
  const id = () => params()['id'] ?? '';
  const operations = usePopulationOperations();
  const user = useSyntheticUser(id);
  const latest = useMutationOutcome(replaySyntheticUser);
  const result = createMemo(() => {
    const outcome = latest();
    return outcome?.phase === 'succeeded' && outcome.result.userId === id()
      ? outcome.result
      : null;
  });
  return (
    <SyntheticUserReplayScreenView
      user={user.shown()}
      result={result()}
      onReplay={() => operations.replay(id())}
    />
  );
}

/** `/admin/observatory/synthetic-users/:id/replay`: wires `SyntheticUserReplayScreenView`, gated on replay. */
export function SyntheticUserReplayScreen(): JSX.Element {
  const decision = useDecision(PERMISSION.syntheticPopulationReplay);
  return (
    <DecisionGate
      decision={decision()}
      testId="synthetic-population-replay-denied"
      denied={(denial) => (
        <SyntheticUserReplayScreenView
          denial={denial}
          user={undefined}
          result={null}
          onReplay={async () => undefined}
        />
      )}
    >
      <ReplayContent />
    </DecisionGate>
  );
}
